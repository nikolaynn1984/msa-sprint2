#!/bin/bash
set -euo pipefail

echo "🏁 Регрессионный тест Hotelio после миграции booking в микросервис"

# ============================================================
# Параметры
# ============================================================
# Монолит (REST) — в compose проброшен 8084:8080
BASE="${API_URL:-http://localhost:8084}"

# База монолита (users, hotels, reviews, promos, старая таблица booking)
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_USER="${DB_USER:-hotelio}"
DB_PASSWORD="${DB_PASSWORD:-hotelio}"
DB_NAME="${DB_NAME:-hotelio}"

# Имена контейнеров — как в docker-compose task2
MONOLITH_DB_CONTAINER="${MONOLITH_DB_CONTAINER:-hotelio-db}"
BOOKING_DB_CONTAINER="${BOOKING_DB_CONTAINER:-hotelio-booking-db}"
HISTORY_DB_CONTAINER="${HISTORY_DB_CONTAINER:-hotelio-history-db}"

pass() { echo "✅ $1"; }
fail() { echo "❌ $1"; exit 1; }

# ============================================================
# Проверка соединения с БД монолита
# ============================================================
echo "🧪 Проверка подключения к БД..."
timeout 2 bash -c "</dev/tcp/${DB_HOST}/${DB_PORT}" \
  || { echo "❌ Не удалось подключиться к ${DB_HOST}:${DB_PORT}"; exit 1; }

# ============================================================
# Фикстуры
# ============================================================
# В монолит: пользователи, отели, отзывы, промокоды, старая таблица booking.
# Таблица booking больше не используется монолитом, но остаётся в старой БД —
# данные в ней нужны для артефакта «SELECT из старой системы».
echo "🧪 Загрузка фикстур в БД монолита..."
PGPASSWORD="${DB_PASSWORD}" psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" "${DB_NAME}" < init-fixtures.sql

# В новую БД booking-service обычные фикстуры не грузим: начальные брони
# создаём через REST монолита ниже — так проверяется gRPC-прокси end-to-end.

# ============================================================
# Начальные бронирования через новую систему (REST монолита -> gRPC)
# Аналог старых INSERT INTO booking из init-fixtures.sql
# ============================================================
echo "🧪 Создание начальных бронирований через монолит..."
curl -sSf -X POST "${BASE}/api/bookings?userId=test-user-2&hotelId=test-hotel-1&promoCode=TESTCODE1" > /dev/null \
  || fail "Не удалось создать начальное бронирование для test-user-2"
curl -sSf -X POST "${BASE}/api/bookings?userId=test-user-3&hotelId=test-hotel-1" > /dev/null \
  || fail "Не удалось создать начальное бронирование для test-user-3"

echo "🧪 Выполнение HTTP-тестов..."

echo ""
echo "Тесты пользователей..."
# 1. Получение пользователя по ID
curl -sSf "${BASE}/api/users/test-user-1" | grep -q 'Alice' && pass "Получение test-user-1 по ID работает" || fail "Пользователь test-user-1 не найден"

# 2. Статус пользователя
curl -sSf "${BASE}/api/users/test-user-1/status" | grep -q 'ACTIVE' && pass "Статус test-user-1: ACTIVE" || fail "Неверный статус пользователя"

# 3. Блэклист
curl -sSf "${BASE}/api/users/test-user-1/blacklisted" | grep -q 'true' && pass "test-user-1 в блэклисте" || fail "Блэклист не работает"

# 4. Активность
curl -sSf "${BASE}/api/users/test-user-1/active" | grep -q 'true' && pass "test-user-1 активен" || fail "Активность не работает"

# 5. Авторизация
curl -sSf "${BASE}/api/users/test-user-1/authorized" | grep -q 'false' && pass "test-user-1 не авторизован (в блэклисте)" || fail "Авторизация работает неправильно"

# 6. VIP-статус
curl -sSf "${BASE}/api/users/test-user-3/vip" | grep -q 'true' && pass "test-user-3 — VIP-пользователь" || fail "VIP-статус не работает"

# 7. Авторизация: положительный кейс
curl -sSf "${BASE}/api/users/test-user-2/authorized" | grep -q 'true' && pass "test-user-2 авторизован" || fail "Авторизация (true) не работает"

echo ""
echo "Тесты отелей..."

# 1. Получение отеля по ID
curl -sSf "${BASE}/api/hotels/test-hotel-1" | grep -q 'Seoul' && pass "test-hotel-1 получен по ID" || fail "test-hotel-1 не найден"

# 2. Проверка operational
curl -sSf "${BASE}/api/hotels/test-hotel-1/operational" | grep -q 'true' && pass "test-hotel-1 работает" || fail "test-hotel-1 не работает"
curl -sSf "${BASE}/api/hotels/test-hotel-3/operational" | grep -q 'false' && pass "test-hotel-3 не работает" || fail "Статус работы test-hotel-3 некорректен"

# 3. Проверка fullyBooked
curl -sSf "${BASE}/api/hotels/test-hotel-2/fully-booked" | grep -q 'true' && pass "test-hotel-2 полностью забронирован" || fail "Статус fullyBooked test-hotel-2 неверен"

# 4. Поиск по городу
curl -sSf "${BASE}/api/hotels/by-city?city=Seoul" | grep -q 'Seoul' && pass "Поиск отелей в Сеуле работает" || fail "Поиск отелей в Сеуле не работает"

# 5. Топ-отели (по рейтингу, limit)
curl -sSf "${BASE}/api/hotels/top-rated?city=Seoul&limit=1" | grep -q 'Seoul' && pass "Топ-отели в Сеуле загружены" || fail "Топ-отели не найдены"

echo ""
echo "Тесты ревью..."

# 1. Отзывы по hotelId
curl -sSf "${BASE}/api/reviews/hotel/test-hotel-1" | grep -q 'Amazing experience' \
  && pass "Отзывы test-hotel-1 найдены" || fail "Отзывы test-hotel-1 не найдены"

# 2. Надёжный отель (>=10 отзывов и avgRating >= 4.0)
curl -sSf "${BASE}/api/reviews/hotel/test-hotel-1/trusted" | grep -q 'true' \
  && pass "test-hotel-1 признан надёжным" || fail "Надёжность test-hotel-1 не определена"

# 3. Сомнительный отель (мало отзывов/низкий рейтинг)
curl -sSf "${BASE}/api/reviews/hotel/test-hotel-3/trusted" | grep -q 'false' \
  && pass "test-hotel-3 НЕ признан надёжным (ожидаемо)" || fail "Надёжность test-hotel-3 некорректно определена"

echo ""
echo "Тесты промокодов..."

# 1. Получение промо по коду
curl -sSf "${BASE}/api/promos/TESTCODE1" | grep -q 'TESTCODE1' && pass "Промокод TESTCODE1 найден" || fail "Промокод TESTCODE1 не найден"

# 2. Проверка VIP промо — для VIP
curl -sSf "${BASE}/api/promos/TESTCODE-VIP/valid?isVipUser=true" | grep -q 'true' && pass "VIP-промо доступен VIP" || fail "VIP-промо НЕ доступен VIP"

# 3. Проверка VIP промо — для обычного
curl -sSf "${BASE}/api/promos/TESTCODE-VIP/valid?isVipUser=false" | grep -q 'false' && pass "VIP-промо недоступен обычному" || fail "VIP-промо доступен обычному"

# 4. Проверка обычного промо
curl -sSf "${BASE}/api/promos/TESTCODE1/valid" | grep -q 'true' && pass "Обычный промо доступен" || fail "Обычный промо недоступен"

# 5. Проверка истекшего промо
curl -sSf "${BASE}/api/promos/TESTCODE-OLD/valid" | grep -q 'false' && pass "Истекший промо недоступен" || fail "Истекший промо доступен"

# 6. Валидация промо для user-2 (обычного)
curl -sSf -X POST "${BASE}/api/promos/validate?code=TESTCODE1&userId=test-user-2" | grep -q 'TESTCODE1' && pass "POST /validate промо прошёл" || fail "POST /validate не прошёл"

echo ""
echo "Тесты бронирования (через монолит -> gRPC booking-service)..."

# 1. Получение всех бронирований через REST монолита
curl -sSf "${BASE}/api/bookings" | tee results/rest-list.json | grep -q 'test-user-2' \
  && pass "Все бронирования получены (REST монолита)" || fail "Бронирования не получены"

# 2. Получение бронирований пользователя
curl -sSf "${BASE}/api/bookings?userId=test-user-2" | grep -q 'test-user-2' && pass "Бронирования test-user-2 найдены" || fail "Нет бронирований test-user-2"

# 3. Успешное бронирование отеля без промо
curl -sSf -X POST "${BASE}/api/bookings?userId=test-user-3&hotelId=test-hotel-1" | grep -q 'test-hotel-1' && pass "Бронирование прошло (без промо)" || fail "Бронирование (без промо) не прошло"

# 4. Успешное бронирование с промо
curl -sSf -X POST "${BASE}/api/bookings?userId=test-user-2&hotelId=test-hotel-1&promoCode=TESTCODE1" | grep -q 'TESTCODE1' && pass "Бронирование с промо прошло" || fail "Бронирование с промо не прошло"

# 5. Ошибка — неактивный пользователь
code=$(curl -s -o /dev/null -w "%{http_code}" -X POST "${BASE}/api/bookings?userId=test-user-0&hotelId=test-hotel-1")
if [[ "$code" == "500" ]]; then
  pass "Отклонено: неактивный пользователь"
else
  fail "Ошибка: сервер принял бронирование от неактивного пользователя (код $code)"
fi

# 6. Ошибка — отель не доверенный
code=$(curl -s -o /dev/null -w "%{http_code}" -X POST "${BASE}/api/bookings?userId=test-user-2&hotelId=test-hotel-3")
if [[ "$code" == "500" ]]; then
  pass "Отклонено: недоверенный отель"
else
  fail "Ошибка: сервер принял бронирование от недоверенного отеля (код $code)"
fi

# 7. Ошибка — отель полностью забронирован
code=$(curl -s -o /dev/null -w "%{http_code}" -X POST "${BASE}/api/bookings?userId=test-user-2&hotelId=test-hotel-2")
if [[ "$code" == "500" ]]; then
  pass "Отклонено: отель полностью забронирован"
else
  fail "Ошибка: сервер принял бронирование в полностью занятом отеле (код $code)"
fi

echo ""
echo "Тесты gRPC booking-service (напрямую)..."

# Листинг броней напрямую через gRPC
docker run --rm --network hotelio-net fullstorydev/grpcurl:latest -plaintext \
  -d '{}' booking-service:9090 booking.BookingService/ListBookings | tee results/grpc-list.json \
  | grep -q 'test-user-2' && pass "ListBookings через gRPC работает" \
  || fail "ListBookings через gRPC не вернул ожидаемые данные"

echo ""
echo "Проверка исторических данных (Kafka -> booking-history-service)..."

# Даём консьюмеру время обработать события
sleep 5

HISTORY_COUNT=$(docker exec "${HISTORY_DB_CONTAINER}" psql -U hotelio -d history -t -A -c \
  "SELECT count(*) FROM booking_history;")
if [[ "${HISTORY_COUNT}" -ge 1 ]]; then
  pass "Исторические записи появились в booking_history (${HISTORY_COUNT} шт.)"
else
  fail "Исторические записи не найдены в booking_history"
fi

echo ""
echo "🧾 SELECT из таблиц booking (старая и новая системы) — для артефактов task2/results/"
docker exec "${MONOLITH_DB_CONTAINER}" psql -U hotelio -d hotelio -c "SELECT * FROM booking;" \
  | tee results/bookings-old.sql
docker exec "${BOOKING_DB_CONTAINER}" psql -U hotelio -d bookings -c "SELECT * FROM booking;" \
  | tee results/bookings-new.sql
docker exec "${HISTORY_DB_CONTAINER}" psql -U hotelio -d history -c "SELECT * FROM booking_history;" \
  | tee results/booking-history.sql

echo ""
echo "✅ Все HTTP-тесты пройдены!"
