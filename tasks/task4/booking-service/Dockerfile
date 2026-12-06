# Используем официальный минимальный образ Go
FROM golang:1.21-alpine

# Пакеты: curl для проверок
RUN apk add --no-cache curl

# Рабочая директория
WORKDIR /app

# Контекст сборки — корень task4: docker build -f booking-service/Dockerfile .
COPY booking-service/main.go .
COPY check-dns.sh .

RUN chmod +x check-dns.sh

# Собрать бинарник из main.go
RUN go build -o booking-service main.go

EXPOSE 8080

CMD ["./booking-service"]
