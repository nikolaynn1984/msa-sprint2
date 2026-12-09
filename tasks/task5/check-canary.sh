#!/bin/bash
set -e
echo "▶️ Проверка Canary (90% v1 / 10% v2)..."
echo "Пример ответа: $(curl -s http://localhost:9090/ping)"
N=100
v1=0; v2=0; other=0
for i in $(seq 1 $N); do
  resp=$(curl -s http://localhost:9090/ping)
  case "$resp" in
    *"v2"*) v2=$((v2+1)) ;;
    *"v1"*) v1=$((v1+1)) ;;
    *) other=$((other+1)); echo "неизвестный ответ: $resp" ;;
  esac
done
echo "Итог из $N запросов: v1=$v1, v2=$v2, прочее=$other"
echo "Ожидаем примерно 90/10 (небольшой разброс — норма)."
