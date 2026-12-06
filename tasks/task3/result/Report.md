# Report. Task 3 — Личный кабинет (GraphQL Federation)

## Цель

Построить личный кабинет поверх доменов бронирований и отелей через
GraphQL Federation (Apollo): каждый домен — субграф, объединённый шлюзом в
суперграф. Дополнительно: ACL на уровне запроса, выделение промокодов в
отдельный субграф с @override и устранение N+1 при загрузке отелей.

## Состав решения

Структура `task3/`:

- `apollo-gateway/` — шлюз (порт 4000), собирает суперграф из трёх субграфов;
- `booking-subgraph/` — бронирования, ACL по заголовку `userid`;
- `hotel-subgraph/` — отели, `__resolveReference` через DataLoader;
- `promocode-subgraph/` — промокоды (мигрированы из монолита), `@override`;
- `docker-compose.yml` — общий для task2 (монолит, booking-домен, Kafka) и task3;
- `README.md`.

## Что сделано

### 1. booking-subgraph (порт 4001)

- Тип `Booking @key(fields: "id")` с полями id, userId, hotelId, promoCode,
  discountPercent, checkIn, checkOut, status; поле `hotel` — ссылка на
  сущность `Hotel`.
- Заглушки заменены реальным вызовом: `GET {MONOLITH_URL}/api/bookings?userId=...`
  (REST монолита из task2). Если монолит недоступен — встроенная заглушка,
  чтобы субграф оставался работоспособным для локальной отладки.
- Реализованы запросы: `bookingsByUser(userId)`, `userBookings(userId)`,
  `booking(id)`.
- **ACL**: в резолверах проверяется заголовок `userid`. Если заголовка нет —
  `ForbiddenError("ACL: отсутствует заголовок userid")`; если заголовок не
  совпадает с запрошенным userId — `ForbiddenError("ACL: пользователь X не
  может смотреть бронирования Y")`. Пользователь видит только свои бронирования.

### 2. hotel-subgraph (порт 4002)

- Тип `Hotel @key(fields: "id")` с полями name, city, address, rating.
- Данные о отелях — внешний источник (REST монолита `GET /api/hotels`);
  при недоступности — заглушка.
- Реализован `__resolveReference` через ID — entity-резолвер для
  `hotel { ... }` внутри бронирования.
- **Решение N+1**: DataLoader создаётся на каждый запрос; `__resolveReference`
  вызывает `hotelLoader.load(id)` вместо отдельного запроса на каждую бронь.
  DataLoader батчит все id за окно батчинга в один вызов и кеширует
  результаты в пределах запроса. Для прямого пакетного доступа добавлен
  запрос `hotelsByIds(ids: [ID!]!): [Hotel]!`.
- В логах батчинг виден явно: `[hotel-subgraph] БАТЧ: N id одним вызовом`.

### 3. promocode-subgraph (порт 4003) — миграция промокодов

- Промокоды вынесены из монолита в отдельный субграф: SUMMER (база 20%,
  актуальная 25%), TESTCODE1 (10%), TESTCODE-VIP (15% -> 30%), TESTCODE-OLD
  (истёк). Логика: проверка срока действия, перечень отелей, к которым
  применим промокод.
- Типы Booking переиспользованы через entity-расширение:
  `extend type Booking @key(fields: "id")` с `@external` полями id и promoCode.
- **@override**: поле `discountPercent` помечено
  `@override(from: "booking-subgraph")` — теперь резолвится промокод-субграфом
  (актуальное значение после проверки акции), а не исходным значением из БД
  бронирований. В запросе `bookingsByUser` поле приходит уже переопределённым
  (для SUMMER: 20% -> 25%).
- **@requires**: `discountInfo @requires(fields: "promoCode")` — для расчёта
  DiscountInfo субграфу передаётся промокод из booking-subgraph.
- Запросы: `validatePromoCode(code, hotelId): DiscountInfo!` (с проверкой
  применимости к отелю) и `activePromoCodes: [DiscountInfo!]!`.

### 4. apollo-gateway (порт 4000)

- `ApolloGateway` + `IntrospectAndCompose`: шлюз сам опрашивает субграфы и
  собирает суперграф. Имена субграфов в конфигурации — booking-subgraph,
  hotel-subgraph, promocode-subgraph (важно: `@override(from: ...)` ссылается
  именно на эти имена).
- Playground доступен на http://localhost:4000/.

### 5. Объединение docker-compose с task2

- Compose из task2 (monolith, monolith-db, booking-service, booking-db,
  booking-history-service, history-db, kafka, zookeeper) объединён с
  сабграфами task3 в один файл. Все сервисы в одной сети `hotelio-net`,
  сабграфы обращаются к монолиту по имени сервиса `http://monolith:8080`.
- Сабграфам передаются переменные окружения MONOLITH_URL и URL субграфов
  для gateway.



## Как проверить

1. `docker compose up -d --build` из `task3/`.
2. GraphQL Playground: http://localhost:4000/ с заголовком `userid: user1`
   (панель HTTP Headers):

   ```graphql
   query {
     bookingsByUser(userId: "user1") {
       id
       hotel { name city }
       discountPercent
     }
   }
