package com.hotelio.history.repository;

import com.hotelio.history.entity.BookingHistoryRecord;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BookingHistoryRepository extends JpaRepository<BookingHistoryRecord, Long> {
    boolean existsByBookingId(String bookingId);
}
