# Circuit Breaking (connectionPool) + выброс нездоровых эндпоинтов
# (outlierDetection) для booking-service. Retries настраиваются в VirtualService.
apiVersion: networking.istio.io/v1alpha3
kind: DestinationRule
metadata:
  name: booking-service
  namespace: default
spec:
  host: booking-service
  trafficPolicy:
    connectionPool:
      http:
        http1:
          maxPendingRequests: 10
        http2:
          maxRequests: 100
        maxRequestsPerConnection: 10
    outlierDetection:
      consecutive5xxErrors: 2
      interval: 1s
      baseEjectionTime: 30s
      maxEjectionPercent: 100
  subsets:
    - name: v1
      labels:
        version: v1
    - name: v2
      labels:
        version: v2
      trafficPolicy:
        connectionPool:
          http:
            maxRequestsPerConnection: 5
        outlierDetection:
          consecutive5xxErrors: 1
          interval: 1s
          baseEjectionTime: 1m
          maxEjectionPercent: 100
