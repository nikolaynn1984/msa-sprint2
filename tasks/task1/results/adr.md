# ADR: Аудит и целевая архитектура монолита Hotelio (task 1)

**Дата:** 2026-12-06
**Статус:** принято
**Автор:** Друзин Николай
**Репозиторий:** `msa-sprint2/hotelio-monolith`


## 1. Контекст

Проведён аудит монолитного Spring Boot-приложения Hotelio: изучен код и
`architecture/readme.md`, приложение и БД запущены в Docker, выполнен
прогон API (см. `task1/results/test-log.txt`). Цель task 1 — зафиксировать
фактическое состояние системы, подсветить ключевые проблемы, описать
целевое состояние и план миграции по Strangler Fig, выбрав первый модуль
к выделению.

## 2. Результаты запуска и проверки

- Окружение: `docker network create hotelio-net`, `docker-compose up -d --build`.
- Компоненты: монолит (8084 → 8080), PostgreSQL 15 (5432), Kafka + Zookeeper.
- Прогон API — запросы и статусы в `task1/results/test-log.txt`.
- Тесты из `tests/readme`:  в test-log.txt