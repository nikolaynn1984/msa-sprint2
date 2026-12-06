package com.hotelio.booking.service;

/** Бизнес-отказ: неактивный/заблокированный юзер, недоступный/недоверенный отель, плохой промокод. */
public class BusinessRejectException extends RuntimeException {
    public BusinessRejectException(String message) { super(message); }
}
