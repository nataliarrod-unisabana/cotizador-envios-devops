# Documento técnico: pipeline CI/CD con seguridad y monitoreo

Laboratorio Unidad 3, Fundamentos de DevOps. Autora: Natalia Rodríguez.
Repositorio: https://github.com/nataliarrod-unisabana/cotizador-envios-devops

## 1. Contexto

El servicio es la API de cotización de envíos del caso Mercado Libre: recibe origen, destino y peso, y devuelve costo y días estimados. En la Unidad 2 se construyó el CI y se definió el CD. En esta unidad el servicio se despliega en Kubernetes, se integran Snyk y SonarQube con resultados visibles y se agrega monitoreo con Prometheus y Grafana.

## 2. Flujo CI/CD

```
push / PR ─► GitHub Actions (CI)                    merge a main ─► Jenkins (CD)
             1. npm ci --ignore-scripts                            1. docker build (tag = SHA)
             2. ESLint                                             2. Trivy: falla con CRITICAL
             3. Jest + cobertura                                   3. push a Docker Hub
             4. npm audit (prod, alta+)                            4. kubectl apply -k overlays/staging
             5. Snyk test (alta+) + resumen + reporte              5. k6 en el clúster: p95 < 500 ms, errores < 0,5 %
             6. Snyk monitor (solo main)                           6. aprobación manual (input)
             7. SonarQube Cloud (quality gate)                     7. kubectl apply -k overlays/produccion
                                                                      rollout status; si falla, rollout undo
                                     Kubernetes ─► /metrics ─► Prometheus ─► Grafana (dashboard + alertas)
```

- **CI** (`.github/workflows/ci.yml`): da retroalimentación en minutos sobre cada cambio. Si una etapa falla, el PR no se puede fusionar.
- **CD** (`Jenkinsfile`): parte de una sola imagen inmutable etiquetada con el SHA, que viaja igual a staging y a producción. Los SLO son la condición de paso y producción requiere aprobación humana.
- **Kubernetes** (`k8s/`): una base común y dos overlays con Kustomize (`cotizador-staging` con 1 réplica, `cotizador` con 3). El Deployment usa *rolling update* con `maxUnavailable: 0`, `readinessProbe` y `livenessProbe` sobre `/health`, y límites de CPU y memoria.
- **Monitoreo** (`monitoring/`): `kube-prometheus-stack` instala Prometheus, Alertmanager, Grafana y kube-state-metrics. Un `ServiceMonitor` le indica a Prometheus que lea `/metrics` del servicio cada 15 s. El dashboard y las alertas se cargan como código (ConfigMap y `PrometheusRule`).

## 3. Herramientas y justificación

| Herramienta | Rol | Por qué |
|---|---|---|
| GitHub Actions | CI | Corre junto al código, sin servidores; el pipeline es YAML versionado |
| Jenkins | CD | Guarda credenciales de Docker Hub y del clúster fuera del repo y permite aprobación manual (`input`) |
| SonarQube Cloud | Análisis estático | Quality gate sobre el código propio: seguridad, mantenibilidad y cobertura |
| Snyk | Dependencias | Base de vulnerabilidades más amplia que la de npm, propone la versión que corrige y monitorea `main` |
| Docker + Trivy | Empaquetado y escaneo | Imagen inmutable; Trivy revisa el sistema base que Snyk y Sonar no ven |
| Kubernetes + Kustomize | Despliegue | Autorreparación (probes), escalado por réplicas y *rollout*/*rollback* declarativos |
| k6 | Pruebas de carga | Convierte los SLO en una condición de paso automática |
| Prometheus | Métricas | Modelo *pull*, estándar en Kubernetes; kube-state-metrics da el estado de los pods |
| Grafana | Visualización y alertas | Dashboard como código y vista de alertas en un solo lugar |

## 4. Métricas y alertas

El servicio expone en `/metrics` (librería `prom-client`):

| Métrica | Para qué |
|---|---|
| `http_requests_total{route,status}` | Tráfico y tasa de errores (SLO de disponibilidad) |
| `http_request_duration_seconds` (histograma) | Latencia p50/p95/p99 (SLO de latencia) |
| `cotizaciones_total` | Métrica de negocio: cotizaciones calculadas |
| `process_*`, `nodejs_*` | CPU, memoria, heap y event loop del proceso |

El dashboard **"Cotizador de envíos: servicio y pods"** muestra: pods listos, reinicios, solicitudes por segundo, % de errores 5xx, latencia p95, cotizaciones, tráfico por ruta, latencia p50/p95/p99, CPU y memoria por pod contra su límite, fase de cada pod y heap de Node.js. Tiene un selector de ambiente (staging o producción).

Alertas (`monitoring/alertas.yaml`), visibles en Grafana > Alerting:

| Alerta | Condición | Severidad |
|---|---|---|
| CotizadorErrores5xxAltos | Errores 5xx > 0,5 % durante 5 min | Crítica |
| CotizadorLatenciaP95Alta | p95 de `/quotes` > 500 ms durante 5 min | Advertencia |
| CotizadorSinPodsListos | 0 réplicas disponibles durante 2 min | Crítica |
| CotizadorPodReiniciando | Más de 2 reinicios en 15 min | Advertencia |
| CotizadorCPUCercaDelLimite | CPU > 80 % del límite durante 5 min | Advertencia |
| CotizadorMemoriaCercaDelLimite | Memoria > 85 % del límite durante 5 min | Advertencia |

Los umbrales salen de los SLO del informe de arquitectura, así que la misma definición se usa en tres lugares: la prueba de carga que decide el paso a producción, el dashboard y las alertas.

## 5. Evidencias

Ver la tabla de evidencias del [README](../README.md#evidencias-laboratorio-u3) y el [informe de seguridad](informe-seguridad.md).

Resultados de la validación local (Docker Desktop + Kubernetes, 4-dic-2026):

| Control | Resultado |
|---|---|
| Snyk | 72 dependencias, 0 vulnerabilidades |
| SonarQube Cloud | Quality gate Passed, A en seguridad/confiabilidad/mantenibilidad, 90,7 % de cobertura |
| Kubernetes | Pod `Running` 1/1, 0 reinicios |
| k6 (SLO) | 50.851 solicitudes en 1 min, p95 = 84 ms, 0 % de errores |
| Prometheus | Target del servicio UP vía ServiceMonitor |
| Grafana | Dashboard con datos y 6 alertas en estado normal |

## 6. Reflexión sobre eficiencia operativa

**La seguridad se movió a la izquierda, pero con prioridades.** En la Unidad 2 el único control de dependencias en el PR era `npm audit`. Al agregar Snyk aparecieron dos lecturas del mismo problema: un hallazgo crítico en `cross-spawn` que en realidad solo vive en las herramientas de desarrollo. Bloquear el pipeline por eso habría frenado al equipo sin reducir el riesgo en producción; ignorarlo tampoco es correcto. La decisión fue bloquear solo por dependencias de producción altas o críticas y dejar el resto como hallazgo visible con recomendación. Más herramientas no es más seguridad si nadie puede actuar sobre lo que reportan.

**Un mismo número en todo el ciclo.** Los SLO (p95 < 500 ms, errores < 0,5 %) se definieron en la arquitectura y ahora gobiernan la prueba de carga del CD, el dashboard y las alertas. Eso evita la discusión de "¿está bien o mal?": un despliegue que incumple el SLO en staging no llega a producción, y si se degrada después, la alerta usa el mismo umbral.

**Kubernetes cambia quién reacciona primero.** Con probes y *rolling update* con `maxUnavailable: 0`, un pod que no responde deja de recibir tráfico y se reinicia sin intervención humana, y un despliegue roto se revierte con `rollout undo`. La persona interviene cuando una alerta indica que la autorreparación no basta (por ejemplo, reinicios repetidos), no en cada fallo.

**Todo como código.** El pipeline, los manifiestos, el dashboard y las alertas están versionados. Montar el entorno completo en un equipo nuevo toma un comando (`scripts/levantar-lab.ps1`), lo que hace reproducible la evidencia y reduce el tiempo de incorporación de alguien nuevo al equipo.

**Lo que falta para producción real.** Jenkins y el clúster local no reflejan la carga real; los SLO deberían recalibrarse con tráfico real, como se discutió en clase. También faltan *tracing* distribuido, alertas enrutadas a un canal del equipo (Alertmanager → Slack/Teams) y escalado automático (HPA) basado en las mismas métricas.
