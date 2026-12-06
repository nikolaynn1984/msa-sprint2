package com.hotelio.booking.kafka;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotelio.booking.entity.Booking;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

/** Публикация события BookingCreated в Kafka (JSON, ключ = userId). */
@Component
public class BookingCreatedProducer {

    private static final Logger log = LoggerFactory.getLogger(BookingCreatedProducer.class);

    private final KafkaTemplate<String, String> kafkaTemplate;
    private final ObjectMapper mapper = new ObjectMapper();

    @Value("${booking.kafka.topic}")
    private String topic;

    public BookingCreatedProducer(KafkaTemplate<String, String> kafkaTemplate) {
        this.kafkaTemplate = kafkaTemplate;
    }

    public void publish(Booking booking) {
        try {
            Map<String, Object> event = new LinkedHashMap<>();
            event.put("bookingId", booking.getId());
            event.put("userId", booking.getUserId());
            event.put("hotelId", booking.getHotelId());
            event.put("promoCode", booking.getPromoCode());
            event.put("discountPercent", booking.getDiscountPercent());
            event.put("price", booking.getPrice());
            event.put("createdAt", booking.getCreatedAt().toString());

            String payload = mapper.writeValueAsString(event);
            kafkaTemplate.send(topic, booking.getUserId(), payload);
            log.info("BookingCreated published: bookingId={}, userId={}, hotelId={}",
                    booking.getId(), booking.getUserId(), booking.getHotelId());
        } catch (Exception e) {
            // событие не должно ломать бронирование; фактическую стратегию
            // надёжности (outbox/retry) описать в README
            log.error("Failed to publish BookingCreated for booking {}", booking.getId(), e);
        }
    }
}
