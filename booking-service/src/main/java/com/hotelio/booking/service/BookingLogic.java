package com.hotelio.booking.service;

import com.hotelio.booking.client.MonolithClient;
import com.hotelio.booking.entity.Booking;
import com.hotelio.booking.kafka.BookingCreatedProducer;
import com.hotelio.booking.repository.BookingRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Бизнес-логика бронирования. Воспроизводит поведение монолитного
 * BookingService по правилам, зашитым в тесты regress.sh:
 *  - юзер существует, active=true, blacklisted=false;
 *  - отель operational=true, fullyBooked=false, trusted=true (считает монолит);
 *  - промокод валидируется через монолит (учёт vipOnly/expired);
 *  - цена = базовая цена - скидка процента.
 *
 * TODO: сверить расчёт цены с монолитом (в фиксатурах test-user-3 без промо
 *  получил price=80 при базе 100 — возможно, в монолите есть VIP-скидка).
 */
@Service
public class BookingLogic {

    private final MonolithClient monolith;
    private final BookingRepository repository;
    private final BookingCreatedProducer producer;

    @Value("${booking.base-price}")
    private double basePrice;

    public BookingLogic(MonolithClient monolith, BookingRepository repository,
                        BookingCreatedProducer producer) {
        this.monolith = monolith;
        this.repository = repository;
        this.producer = producer;
    }

    public Booking create(String userId, String hotelId, String promoCode) {
        // 1. Пользователь
        Map<String, Object> user = monolith.getUser(userId);
        if (user == null || user.isEmpty()) {
            throw new BusinessRejectException("User not found: " + userId);
        }
        if (!Boolean.TRUE.equals(MonolithClient.field(user, "active", null))) {
            throw new BusinessRejectException("User is not active: " + userId);
        }
        if (Boolean.TRUE.equals(MonolithClient.field(user, "blacklisted", null))) {
            throw new BusinessRejectException("User is blacklisted: " + userId);
        }

        // 2. Отель
        Map<String, Object> hotel = monolith.getHotel(hotelId);
        if (hotel == null || hotel.isEmpty()) {
            throw new BusinessRejectException("Hotel not found: " + hotelId);
        }
        if (!Boolean.TRUE.equals(MonolithClient.field(hotel, "operational", null))) {
            throw new BusinessRejectException("Hotel is not operational: " + hotelId);
        }
        if (Boolean.TRUE.equals(MonolithClient.field(hotel, "fullyBooked", null))) {
            throw new BusinessRejectException("Hotel is fully booked: " + hotelId);
        }
        if (!monolith.isHotelTrusted(hotelId)) {
            throw new BusinessRejectException("Hotel is not trusted: " + hotelId);
        }

        // 3. Промокод (если передан)
        double discountPercent = 0.0;
        if (promoCode != null && !promoCode.isBlank()) {
            Map<String, Object> promo = monolith.validatePromo(promoCode, userId);
            if (promo == null || promo.isEmpty()) {
                throw new BusinessRejectException("Promo code is not valid: " + promoCode);
            }
            Object d = MonolithClient.field(promo, "discount", 0.0);
            discountPercent = d instanceof Number n ? n.doubleValue() : 0.0;
        }

        // 4. Цена
        double price = basePrice * (1.0 - discountPercent / 100.0);

        // 5. Сохранение
        Booking booking = new Booking();
        booking.setId(UUID.randomUUID().toString());
        booking.setUserId(userId);
        booking.setHotelId(hotelId);
        booking.setPromoCode(promoCode == null || promoCode.isBlank() ? null : promoCode);
        booking.setDiscountPercent(discountPercent);
        booking.setPrice(price);
        booking.setCreatedAt(Instant.now());
        Booking saved = repository.save(booking);

        // 6. Событие в Kafka
        producer.publish(saved);

        return saved;
    }
}
