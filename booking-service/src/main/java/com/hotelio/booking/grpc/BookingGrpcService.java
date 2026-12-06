package com.hotelio.booking.grpc;

import com.hotelio.booking.entity.Booking;
import com.hotelio.booking.repository.BookingRepository;
import com.hotelio.booking.service.BookingLogic;
import com.hotelio.booking.service.BusinessRejectException;
import com.hotelio.proto.booking.*;
import io.grpc.Status;
import io.grpc.stub.StreamObserver;
import net.devh.boot.grpc.server.service.GrpcService;

import java.util.List;

@GrpcService
public class BookingGrpcService extends BookingServiceGrpc.BookingServiceImplBase {

    private final BookingLogic logic;
    private final BookingRepository repository;

    public BookingGrpcService(BookingLogic logic, BookingRepository repository) {
        this.logic = logic;
        this.repository = repository;
    }

    @Override
    public void createBooking(BookingRequest request, StreamObserver<BookingResponse> responseObserver) {
        try {
            String promo = request.getPromoCode();
            Booking b = logic.create(request.getUserId(), request.getHotelId(),
                    (promo == null || promo.isBlank()) ? null : promo);

            responseObserver.onNext(toResponse(b));
            responseObserver.onCompleted();
        } catch (BusinessRejectException e) {
            responseObserver.onError(
                    Status.FAILED_PRECONDITION.withDescription(e.getMessage()).asRuntimeException());
        } catch (Exception e) {
            responseObserver.onError(
                    Status.INTERNAL.withDescription(e.getMessage()).asRuntimeException());
        }
    }

    @Override
    public void listBookings(BookingListRequest request, StreamObserver<BookingListResponse> responseObserver) {
        try {
            List<Booking> bookings = repository.findByUserIdOrderByCreatedAtDesc(request.getUserId());
            BookingListResponse.Builder builder = BookingListResponse.newBuilder();
            for (Booking b : bookings) {
                builder.addBookings(toResponse(b));
            }
            responseObserver.onNext(builder.build());
            responseObserver.onCompleted();
        } catch (Exception e) {
            responseObserver.onError(
                    Status.INTERNAL.withDescription(e.getMessage()).asRuntimeException());
        }
    }

    private BookingResponse toResponse(Booking b) {
        return BookingResponse.newBuilder()
                .setId(b.getId())
                .setUserId(b.getUserId())
                .setHotelId(b.getHotelId())
                .setPromoCode(b.getPromoCode() == null ? "" : b.getPromoCode())
                .setDiscountPercent(b.getDiscountPercent())
                .setPrice(b.getPrice())
                .setCreatedAt(b.getCreatedAt().toString())
                .build();
    }
}
