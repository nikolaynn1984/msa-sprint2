# Task 5 — Istio Service Mesh: управление трафиком booking-service

## 1. Цель
Настроить Service Mesh (Istio) для booking-service: канареечный релиз (90/10),
fallback-маршрут, Retry и Circuit Breaking, фича-флаг через EnvoyFilter.

## 2. Изменения относительно task4
- В helm-чарт добавлены `appName` и `version`: лейбл `version` на подах,
  селекторы деплоя по `app+version`, селектор Service только по `app`
  (один Service собирает поды обеих версий).
- Service в чарте включается флагом `service.enabled` — релиз v2 не создаёт
  дубликат Service, сохраняется DNS-имя `booking-service` (нужно для
  DestinationRule и check-dns.sh).
- `/ping` возвращает JSON с `version` и `featureEnabled` — так версии
  различимы в проверочных скриптах. Ответ по-прежнему содержит `pong`,
  поэтому CI-тест task4 (`grep -q pong`) не сломан.
- v2 отличается от v1 не образом, а конфигурацией: env `VERSION=v2` и
  реакция на заголовок `X-Feature-Enabled` (values-v1.yaml / values-v2.yaml).

## 3. Компоненты Istio
- **Gateway** (`gateway.yaml`) — точка входа трафика через ingress-gateway.
- **VirtualService** (`virtual-service.yaml`) — canary 90% v1 / 10% v2,
  два объекта: для внешнего трафика (gateway) и внутреннего (mesh).
- **DestinationRule** (`destination-rule.yaml`) — сабсеты v1/v2,
  Circuit Breaking (`connectionPool`) и выброс нездоровых подов
  (`outlierDetection`).
- **EnvoyFilter** (`envoy-filter.yaml`) — feature flag: маршрут с матч-условием
  `X-Feature-Enabled: true` вставляется первым (INSERT_FIRST) перед
  канареечным маршрутом, поэтому такой запрос гарантированно уходит в v2.

## 4. Retries и Circuit Breaking
- Retries: `attempts: 3`, `perTryTimeout: 2s`, `retryOn: 5xx,connect-failure,reset` (VirtualService).
- Circuit Breaking: `maxPendingRequests`, `maxRequests`, `maxRequestsPerConnection` (DestinationRule).
- Outlier detection: после 2 ошибок подряд под v1 выбрасывается на 30с,
  трафик идёт к живым подам.

## 5. Fallback
Нативного failover между сабсетами одного сервиса в Istio нет (известное
ограничение API, см. issue istio#20778). Выбранное решение:
- при падении одного пода v1 трафик переживается выжившим подом + retries
  (replicaCount v1 = 2) — штатная проверка check-fallback.sh проходит;
- при полном выводе v1 из строя веса канарейки сдвигаются на v2
  (kubectl patch virtualservice ...) — так это делается в продакшене
  (Argo Rollouts).

## 6. Результаты проверок
(вставьте сюда выводы скриптов или ссылки на логи/скриншоты)
- check-istio.log: ...
- check-canary.log: ...
- check-fallback.log: ...
- check-feature-flag.log: ...

## 7. Выводы
(короткое резюме: что заработало, какие ограничения, что можно улучшить)
