package com.hotelio.history.consumer;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotelio.history.entity.BookingHistoryRecord;
import com.hotelio.history.repository.BookingHistoryRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.OffsetDateTime;

/** Слушает BookingCreated и пишет историческую запись асинхронно. */
@Component
public class BookingCreatedConsumer {

    private static final Logger log = LoggerFactory.getLogger(BookingCreatedConsumer.class);

    private final BookingHistoryRepository repository;
    private final ObjectMapper mapper = new ObjectMapper();

    public BookingCreatedConsumer(BookingHistoryRepository repository) {
        this.repository = repository;
    }

    @KafkaListener(topics = "${booking.kafka.topic}", groupId = "booking-history")
    public void onBookingCreated(String payload) {
        try {
            JsonNode n = mapper.readTree(payload);
            String bookingId = n.path("bookingId").asText();
            if (repository.existsByBookingId(bookingId)) {
                log.info("Duplicate BookingCreated ignored: {}", bookingId);
                return;
            }
            BookingHistoryRecord rec = new BookingHistoryRecord();
            rec.setBookingId(bookingId);
            rec.setUserId(n.path("userId").asText());
            rec.setHotelId(n.path("hotelId").asText());
            rec.setPromoCode(n.path("promoCode").asText(null));
            rec.setDiscountPercent(n.path("discountPercent").asDouble(0.0));
            rec.setPrice(n.path("price").asDouble(0.0));
            String createdAt = n.path("createdAt").asText();
            rec.setEventCreatedAt(parse(createdAt));
            rec.setProcessedAt(Instant.now());
            repository.save(rec);
            log.info("History record saved: bookingId={}, userId={}, hotelId={}",
                    bookingId, rec.getUserId(), rec.getHotelId());
        } catch (Exception e) {
            log.error("Failed to process BookingCreated: {}", payload, e);
            // TODO: стратегия ретраев/DLQ — описать в README task2
        }
    }

    private Instant parse(String iso) {
        try {
            return OffsetDateTime.parse(iso).toInstant();
        } catch (Exception e) {
            return Instant.parse(iso);
        }
    }
}
