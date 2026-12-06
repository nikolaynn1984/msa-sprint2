package com.hotelio.booking.client;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestTemplate;

import java.util.Map;

/**
 * REST-клиент к монолиту. Ответы парсятся в Map, ключи ищутся и в camelCase,
 * и в snake_case — так клиент терпим к формату ответов монолита.
 * TODO: сверить реальные форматы ответов монолита (см. NOTES.md).
 */
@Component
public class MonolithClient {

    private final RestTemplate http = new RestTemplate();

    @Value("${monolith.base-url}")
    private String baseUrl;

    public Map<String, Object> getUser(String userId) {
        return http.getForObject(baseUrl + "/api/users/{id}", rawMapClass(), userId);
    }

    public Map<String, Object> getHotel(String hotelId) {
        return http.getForObject(baseUrl + "/api/hotels/{id}", rawMapClass(), hotelId);
    }

    /** «Доверенный» ли отель — считает монолит по отзывам. */
    public boolean isHotelTrusted(String hotelId) {
        Boolean r = http.getForObject(baseUrl + "/api/reviews/hotel/{id}/trusted", Boolean.class, hotelId);
        return Boolean.TRUE.equals(r);
    }

    /** Валидация промокода; при невалидном коде монолит вернёт ошибку — RestTemplate бросит исключение. */
    public Map<String, Object> validatePromo(String code, String userId) {
        return http.postForObject(
                baseUrl + "/api/promos/validate?code={c}&userId={u}",
                null, rawMapClass(), code, userId);
    }

    /** Универсальный доступ к полю: ищем и camelCase, и snake_case варианты. */
    public static Object field(Map<String, Object> map, String camel, Object fallback) {
        if (map == null) return fallback;
        String snake = camel.replaceAll("([a-z0-9])([A-Z])", "$1_$2").toLowerCase();
        if (map.containsKey(camel)) return map.get(camel);
        if (map.containsKey(snake)) return map.get(snake);
        return fallback;
    }

    private Class<Map<String, Object>> rawMapClass() {
        return (Class<Map<String, Object>>) (Class<?>) (Map.class);
    }
}
