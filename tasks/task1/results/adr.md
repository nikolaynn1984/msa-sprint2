# ADR: Аудит монолита Hotelio (task 1)

**Дата:** 2026-12-06
**Статус:** принято
**Автор:** Друзин Николай
**Репозиторий:** `msa-sprint2/hotelio-monolith`

---

## 1. Контекст

В рамках task 1 проведён аудит монолитного Spring Boot-приложения Hotelio:
инвентаризация реальных REST-эндпоинтов (вопреки документации), запуск в
Docker и прогон всех эндпоинтов с сохранением доказательств в
`task1/results/test-log.txt`.

Цель — зафиксировать фактическое состояние монолита и найденные проблемы.

## 2. Архитектура (как есть)

### 2.1 Состав

- **Монолит** — Spring Boot (JDK 17), пакет `com.hotelio.monolith`,
  внутренний порт **8080**, наружу проброшен как **8084**.
- **PostgreSQL 15** — контейнер `hotelio-db`, порт 5432, данные в volume
  `monolith-db-data`. Учётные данные: `hotelio/hotelio`, БД `hotelio`.
- **Kafka + Zookeeper** (`cp-kafka:7.2.1`, `cp-zookeeper`) — подняты
  docker-compose; монолитом в текущем виде не используются.
- **Сеть** `hotelio-net` — внешняя docker-сеть (создана вручную:
  `docker network create hotelio-net`).

### 2.2 Стек и сборка

- Java: Microsoft OpenJDK 17.0.21.1 LTS (локально), `gradle:8.14-jdk17`
  (внутри образа).
- Сборка: Gradle wrapper, `gradle build -x test` внутри Dockerfile
  (многоэтапная сборка: этап сборки на `gradle:8.14-jdk17`, этап запуска —
  `eclipse-temurin:17-jre`).
- **Добавлено в диф:** `Dockerfile` (в корне `hotelio-monolith`) и
  `.dockerignore` (исключает `.gradle`, `build`, `.idea`, локальный
  `gradle.properties` — путь `org.gradle.java.home` с Windows-путём ломал
  сборку внутри Linux-контейнера).

## 3. Инвентаризация эндпоинтов (реальные, по коду)

> Документация (`readme`) местами расходится с кодом — расхождения
> перечислены в разделе 4. Путь `/bookings` из readme **не существует**;
> реально всё живёт под префиксом `/api`.

| Домен | Метод и путь | Примечание |
|---|---|---|
| users | `GET /api/users/{id}` | карточка пользователя |
| users | `GET /api/users/{id}/status` | статус активности |
| users | `GET /api/users/{id}/blacklisted` | чёрный список |
| hotels | `GET /api/hotels/{id}` | карточка отеля |
| hotels | `GET /api/hotels/top-rated?city=&limit=` | рабочий путь |
| hotels | ~~`GET /api/hotels/top?city=&count=`~~ | в readme, в коде отсутствует → 404 |
| bookings | `GET /api/bookings?userId=` | без `userId` возвращает **все** брони |
| bookings | `POST /api/bookings?userId=&hotelId=&promoCode=` | параметры через **query string**, JSON в теле не принимается |
| promos | `GET /api/promos/{code}` | карточка промокода |
| promos | `POST /api/promos/validate?code=&userId=` | проверка промокода |
| reviews | `GET /api/reviews/hotel/{id}` | отзывы по отелю |
| reviews | `GET /api/reviews/hotel/{id}/trusted` | «доверенные» отзывы |

*(таблицу сверить с фактическими маппингами контроллеров —
`@RequestMapping` в `controller/*.java`)*

## 4. Найденные проблемы

| № | Проблема | Доказательство (из test-log) | Влияние |
|---|---|---|---|
| П1 | <заполнить по заданию> | — | — |
| П2 | <заполнить по заданию> | — | — |
| П3 | <заполнить по заданию> | — | — |
| П4 | Документация описывает несуществующие пути (`/bookings`, `/hotels/top?count=`); фактические — `/api/...` и `/hotels/top-rated?limit=` | 404 на `/bookings` и на `top?...`; 200 на `/api/bookings` и `top-rated?...` | Разработчик по докам не найдёт API |
| П5 | `GET /api/bookings` без параметров возвращает брони **всех** пользователей | JSON со списком чужих броней без авторизации | Утечка данных |
| П6 | <заполнить по заданию> | — | — |
| П7 | `createBooking` принимает `promoCode`, но связь с проверкой промокода (или её отсутствие) — по факту прогонов | сравнить `POST ...&promoCode=SUMMER2024` с ответом `POST /api/promos/validate` | Скидка может не применяться или применяться без валидации |
| П8 | Нарушение контракта: вместо 400 на некорректный запрос сервер отвечает **500** | `POST /api/bookings` без параметров → `{"status":500, ...}` + стек-трейс в `monolith-error.log` | Клиенты не могут отличить свою ошибку от серверной; нельзя строить ретраи |
| П9 | `POST /api/bookings` принимает данные через **query-параметры** (`@RequestParam`), а не тело запроса | код `BookingController.createBooking` | Нецелевой REST-контракт |

*(П1–П3, П6 — если в задании фигурируют другие нумерованные проблемы,
перенести сюда с доказательствами из лога.)*

## 5. Технические заметки

- Локальный `gradle.properties` с Windows-путём `org.gradle.java.home`
  недопустим внутри контейнера — исключён `.dockerignore`-ом.
- Предупреждение `the attribute "version" is obsolete` в docker-compose —
  строку `version: "3.8"` можно удалить (косметика).
- Стек-трейс причины 500 приложен: `task1/results/monolith-error.log`.
- При первом подъёме возможна гонка «монолит стартует раньше БД» —
  лечится рестартом монолита; в compose можно добавить `depends_on`
  с healthcheck (опционально).

## 6. Ссылки на доказательства

- `task1/results/test-log.txt` — прогон всех эндпоинтов (запрос → статус).
- `task1/results/monolith-error.log` — лог монолита с причиной 500.
- `hotelio-architecture.png` — диаграмма окружения.
