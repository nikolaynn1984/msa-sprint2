package com.hotelio.history.entity;

import jakarta.persistence.*;

import java.time.Instant;

/** Историческая запись о бронировании (поток событий из Kafka, без доступа к боевой БД). */
@Entity
@Table(name = "booking_history")
public class BookingHistoryRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "booking_id", nullable = false, length = 36)
    private String bookingId;

    @Column(name = "user_id", nullable = false, length = 64)
    private String userId;

    @Column(name = "hotel_id", nullable = false, length = 64)
    private String hotelId;

    @Column(name = "promo_code", length = 64)
    private String promoCode;

    @Column(name = "discount_percent")
    private double discountPercent;

    @Column(name = "price")
    private double price;

    @Column(name = "event_created_at", nullable = false)
    private Instant eventCreatedAt;

    @Column(name = "processed_at", nullable = false)
    private Instant processedAt;

    public Long getId() { return id; }
    public String getBookingId() { return bookingId; }
    public void setBookingId(String v) { this.bookingId = v; }
    public String getUserId() { return userId; }
    public void setUserId(String v) { this.userId = v; }
    public String getHotelId() { return hotelId; }
    public void setHotelId(String v) { this.hotelId = v; }
    public String getPromoCode() { return promoCode; }
    public void setPromoCode(String v) { this.promoCode = v; }
    public double getDiscountPercent() { return discountPercent; }
    public void setDiscountPercent(double v) { this.discountPercent = v; }
    public double getPrice() { return price; }
    public void setPrice(double v) { this.price = v; }
    public Instant getEventCreatedAt() { return eventCreatedAt; }
    public void setEventCreatedAt(Instant v) { this.eventCreatedAt = v; }
    public Instant getProcessedAt() { return processedAt; }
    public void setProcessedAt(Instant v) { this.processedAt = v; }
}
