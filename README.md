# Cotizador de envíos: proyecto Fundamentos DevOps

API que calcula el costo y los días estimados de un envío. Es el servicio del caso de estudio del grupo, inspirado en Mercado Envíos (Mercado Libre). Implementa la arquitectura de herramientas de la Actividad 2.

**Laboratorios Unidad 2 (CI/CD) y Unidad 3 (Kubernetes, seguridad y monitoreo).** Autora: Natalia Rodríguez.

| Enlace | |
|---|---|
| Ejecuciones del CI | [GitHub Actions](https://github.com/nataliarrod-unisabana/cotizador-envios-devops/actions) |
| Análisis estático | [SonarQube Cloud](https://sonarcloud.io/project/overview?id=nataliarrod-unisabana_cotizador-envios-devops) |
| Arquitectura (Actividad 2) | [Informe](docs/Informe_Arquitectura_DevOps.pdf?raw=true) · [Diagrama](docs/arquitectura.png) |
| Documento técnico (U3) | [docs/documento-tecnico.md](docs/documento-tecnico.md) |
| Informe de seguridad (U3) | [docs/informe-seguridad.md](docs/informe-seguridad.md) |
| Evidencias | [docs/evidencias](docs/evidencias) |

![Arquitectura DevOps](docs/arquitectura.png)

## La API

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/health` | Estado del servicio |
| POST | `/quotes` | Cotiza un envío |
| GET | `/metrics` | Métricas en formato Prometheus |

```bash
curl -X POST http://localhost:8080/quotes \
  -H 'Content-Type: application/json' \
  -d '{"originZip":"110111","destinationZip":"050001","weightKg":2}'
# {"cost":9900,"currency":"COP","estimatedDays":2}
```

## Correr en local

```bash
npm ci
npm run lint
npm test          # pruebas unitarias con cobertura
npm start         # http://localhost:8080

# o con Docker, la misma imagen que va a staging y producción
docker build -t cotizador-envios .
docker run -p 8080:8080 cotizador-envios
```

## Flujo CI/CD

```
PR / push ──► GitHub Actions (CI) ──► merge a main ──► Jenkins (CD)
              lint                                     clonar
              pruebas unitarias                        docker build
              npm audit (dependencias)                 Trivy (falla si hay CRITICAL)
              Snyk (dependencias)                      push a Docker Hub
              SonarQube Cloud                          (Artifact Registry si hay GCP)
              (quality gate)                           Kubernetes staging
                                                       pruebas de carga k6 (SLO)
                                                       aprobación manual
                                                       Kubernetes producción (rollback automático)

Kubernetes ──► /metrics ──► Prometheus ──► Grafana (dashboard + alertas)
```

### CI: GitHub Actions (`.github/workflows/ci.yml`)

Corre en cada push y en cada pull request a `main` (también se puede lanzar a mano desde la pestaña Actions):

1. Checkout del código.
2. Instalación de dependencias (`npm ci`).
3. Lint (ESLint).
4. Pruebas unitarias con cobertura (Jest).
5. Escaneo de dependencias (`npm audit --omit=dev --audit-level=high`). Falla si una dependencia de producción tiene vulnerabilidades altas o críticas.
6. Snyk (`snyk test --severity-threshold=high`): falla con vulnerabilidades altas o críticas, publica un resumen en la ejecución y guarda el reporte `snyk-report`. En `main` además corre `snyk monitor`.
7. Análisis estático con SonarQube Cloud. Si el quality gate falla, el check falla y el PR no se puede fusionar (con la rama `main` protegida).

### CD: Jenkins (`Jenkinsfile`)

Se dispara con el merge a `main`. Las credenciales (Docker Hub y `kubeconfig`) viven en Jenkins, no en el repositorio. En la Unidad 3 el destino pasó de Cloud Run a **Kubernetes**.

| Stage | Qué hace |
|---|---|
| Clonar repositorio | `checkout scm` |
| Construir imagen Docker | Imagen etiquetada con el SHA del commit |
| Escanear imagen (Trivy) | Detiene el pipeline si hay vulnerabilidades críticas |
| Publicar en Docker Hub | `docker push` con la credencial `dockerhub` de Jenkins (pedido por la guía) |
| Publicar en Artifact Registry | Solo si `GCP_PROJECT` está configurado (para GKE) |
| Desplegar en Kubernetes: staging | `kubectl apply -k k8s/overlays/staging`, cambia la imagen y espera el `rollout status` |
| Pruebas de carga con SLO | k6 como pod dentro del clúster; p95 < 500 ms y errores < 0,5 % como condición de paso |
| Aprobación para producción | Paso `input` manual |
| Desplegar en Kubernetes: producción | Overlay `produccion` (3 réplicas); si el rollout falla, `kubectl rollout undo` |

## Herramientas y justificación

| Fase | Herramienta | Por qué en este caso |
|---|---|---|
| Código y revisión | GitHub (ramas cortas + pull requests) | El PR es el punto donde el equipo revisa y donde corre el CI |
| CI | GitHub Actions | Corre junto al código en cada push y PR, sin servidores que mantener; el pipeline es YAML versionado |
| Pruebas | Jest + Supertest, ESLint | Estándar en Node.js; generan la cobertura que lee Sonar |
| Análisis estático | SonarQube Cloud | Quality gate que bloquea el merge si baja la calidad o aparecen problemas de seguridad |
| Dependencias | npm audit + Snyk + Dependabot | `npm audit` y Snyk cortan el PR si hay una vulnerabilidad alta (Snyk además recomienda la versión que corrige y monitorea `main`); Dependabot abre PRs de actualización cada semana |
| CD | Jenkins | Corre dentro de GCP con cuenta de servicio (sin llaves en el repo) y permite aprobación manual (`input`) |
| Empaquetado y seguridad de imagen | Docker + Trivy | Una sola imagen inmutable; Trivy revisa el sistema base y librerías que el CI no ve |
| Registro y despliegue | Docker Hub + Kubernetes (Kustomize) | Imagen pública que cualquier clúster descarga; probes, rolling update y rollback declarativos |
| Monitoreo | Prometheus + Grafana (kube-prometheus-stack) | Métricas del servicio y del clúster, dashboard y alertas como código |
| Pruebas de carga | k6 | Los SLO del servicio son la condición de paso en staging |

## Cambios respecto a la arquitectura

- **Se añadió `npm audit` al CI.** La arquitectura cubría dependencias con Dependabot (semanal) y Trivy (sobre la imagen, en el CD). `npm audit` adelanta el control al PR, antes del merge, sin instalar herramientas extra.
- **Docker Hub además de Artifact Registry.** La guía del laboratorio pide publicar la imagen en Docker Hub; la arquitectura usa Artifact Registry (misma nube e IAM que Cloud Run). El Jenkinsfile hace las dos cosas: Docker Hub con una credencial guardada en Jenkins y Artifact Registry con la cuenta de servicio de GCP.
- **U3: Cloud Run → Kubernetes.** La guía de la Unidad 3 pide despliegue en Kubernetes, así que Jenkins despliega con `kubectl` y Kustomize. Artifact Registry queda condicionado a que exista un proyecto GCP (`GCP_PROJECT`).

## Evidencias

Todas las capturas están en [`docs/evidencias`](docs/evidencias). Cada evidencia enlaza al resultado real en GitHub o SonarQube Cloud y a su captura.

| # | Evidencia | En vivo | Captura |
|---|---|---|---|
| 1 | Lint y pruebas en local | | [01](docs/evidencias/01-tests-local.png) |
| 2 | API respondiendo en local (`/health`, `POST /quotes`) | | [02](docs/evidencias/02-api-local.png) |
| 3 | Primera ejecución del CI | [Actions](https://github.com/nataliarrod-unisabana/cotizador-envios-devops/actions/workflows/ci.yml) | [03](docs/evidencias/03-primer-ci.png) |
| 4 | Etapas del CI en verde | [Actions](https://github.com/nataliarrod-unisabana/cotizador-envios-devops/actions/workflows/ci.yml) | [04](docs/evidencias/04-etapas-ci.png) |
| 5 | `npm audit` sin vulnerabilidades | [Actions](https://github.com/nataliarrod-unisabana/cotizador-envios-devops/actions/workflows/ci.yml) | [05](docs/evidencias/05-npm-audit.png) |
| 5a | PRs automáticos de Dependabot | [Pull requests](https://github.com/nataliarrod-unisabana/cotizador-envios-devops/pulls?q=is%3Apr+author%3Aapp%2Fdependabot) | [05a](docs/evidencias/05a-dependabot.png) |
| 6a | Primer análisis de Sonar: 2 hallazgos de seguridad | | [06a](docs/evidencias/06a-sonar-issues.png) |
| 6 | Quality gate Passed, 88,5 % de cobertura | [SonarQube Cloud](https://sonarcloud.io/summary/overall?id=nataliarrod-unisabana_cotizador-envios-devops&branch=main) | [06](docs/evidencias/06-sonarqube.png) |
| 7 | PR con dependencia vulnerable bloqueado | [PR #9](https://github.com/nataliarrod-unisabana/cotizador-envios-devops/pull/9) | [07](docs/evidencias/07-pr-bloqueado.png) |
| 8 | `npm audit` detecta `lodash` (severidad alta) | [Checks del PR #9](https://github.com/nataliarrod-unisabana/cotizador-envios-devops/pull/9/checks) | [08](docs/evidencias/08-audit-lodash.png) |
| 9 | Jenkinsfile con los stages del CD | [Jenkinsfile](Jenkinsfile) | [09](docs/evidencias/09-jenkinsfile.png) |
| 9b | Stage de publicación en Docker Hub | [Jenkinsfile, líneas 47-64](https://github.com/nataliarrod-unisabana/cotizador-envios-devops/blob/main/Jenkinsfile#L47-L64) | [09b](docs/evidencias/09b-jenkinsfile-dockerhub.png) |
| 10 | Historial incremental del repositorio | [Commits](https://github.com/nataliarrod-unisabana/cotizador-envios-devops/commits/main) | |

### CI en verde con todas sus etapas

![Etapas del CI](docs/evidencias/04-etapas-ci.png)

### SonarQube Cloud: hallazgos y corrección

El primer análisis encontró 2 problemas de seguridad. Se corrigieron en el commit `fix: corrige hallazgos de seguridad de SonarQube`:

| Hallazgo | Severidad | Corrección |
|---|---|---|
| `npm ci` ejecuta scripts de instalación de terceros | Media | `npm ci --ignore-scripts` en el CI y en el Dockerfile |
| Express expone el header `X-Powered-By` | Baja | `app.disable('x-powered-by')` y una prueba que lo verifica |

![Quality gate en verde](docs/evidencias/06-sonarqube.png)

### El CI bloquea una dependencia vulnerable

El PR #9 agrega `lodash@4.17.15` a propósito. `npm audit` falla, la protección de `main` impide el merge y el PR se cerró sin fusionar.

![PR bloqueado](docs/evidencias/07-pr-bloqueado.png)

## Configuración

- **SonarQube Cloud:** proyecto importado desde GitHub, análisis automático desactivado, `sonar.organization` y `sonar.projectKey` en `sonar-project.properties` y `SONAR_TOKEN` como secreto del repo. Sin el secreto, el paso se salta.
- **GCP (para ejecutar el CD):** repositorio `cotizador-envios` en Artifact Registry y el ID del proyecto en `GCP_PROJECT` del `Jenkinsfile`.
- **Jenkins (para ejecutar el CD):** pipeline multibranch apuntando a este repo, con Docker y `gcloud` en el agente, y una credencial `dockerhub` (usuario + token de Docker Hub).
- **Dependabot** (`.github/dependabot.yml`) revisa dependencias y actions cada semana.

## Laboratorio U3: Kubernetes, seguridad y monitoreo

### Estructura nueva

```
k8s/base/                 Deployment (probes, límites, sin root), Service, ServiceMonitor
k8s/overlays/staging/     namespace cotizador-staging, 1 réplica
k8s/overlays/produccion/  namespace cotizador, 3 réplicas
monitoring/               valores de kube-prometheus-stack, dashboard de Grafana y alertas (PrometheusRule)
scripts/levantar-lab.ps1  levanta todo en Docker Desktop (Windows) en un comando
src/metrics.js            métricas Prometheus del servicio (/metrics)
```

### Levantar el entorno (Windows + Docker Desktop)

Requisitos: Docker Desktop con Kubernetes activado (Settings > Kubernetes) y Helm (`winget install Helm.Helm`).

```powershell
powershell -ExecutionPolicy Bypass -File scripts\levantar-lab.ps1
kubectl -n monitoring port-forward svc/monitoring-grafana 3000:80      # http://localhost:3000 (admin / admin-lab)
kubectl -n monitoring port-forward svc/monitoring-kube-prometheus-prometheus 9090:9090
```

El script construye la imagen, instala Prometheus + Grafana con Helm, carga el dashboard y las alertas, despliega el servicio en staging (los mismos pasos del `Jenkinsfile`) y genera tráfico con k6.

### Evidencias laboratorio U3

Validación local en Docker Desktop con Kubernetes (Windows), 4-dic-2026. Resultados reales de cada herramienta:

| # | Evidencia | Resultado | Captura |
|---|---|---|---|
| 11 | CI con Snyk en verde | 72 dependencias analizadas, 0 vulnerabilidades | [11](docs/evidencias/11-ci-snyk.png) |
| 12 | Proyecto monitoreado en snyk.io | 0 C / 0 H / 0 M / 0 L | [12](docs/evidencias/12-snyk-dashboard.png) |
| 13 | SonarQube Cloud | Quality gate Passed, A en seguridad, confiabilidad y mantenibilidad, 90,7 % de cobertura, 0 % duplicación | [13](docs/evidencias/13-sonarqube.png) |
| 14 | Pod y Service en Kubernetes | Pod `Running` 1/1, 0 reinicios | [14](docs/evidencias/14-pods-k8s.png) |
| 15 | Prueba de carga k6 (SLO) | 50.851 solicitudes, p95 = 84 ms (< 500 ms), 0 % errores (< 0,5 %) | [15](docs/evidencias/15-k6-slo.png) |
| 16 | Target en Prometheus | `serviceMonitor/cotizador-staging/cotizador-envios` 1/1 UP | [16](docs/evidencias/16-prometheus-targets.png) |
| 17 | Dashboard de Grafana: servicio | Pods listos, reinicios, req/s, errores, latencia p95, cotizaciones | [17](docs/evidencias/17-grafana-dashboard.png) |
| 17b | Dashboard de Grafana: CPU, memoria y estado de pods | CPU por pod, memoria (~30 MiB), fase `Running`, heap de Node.js | [17b](docs/evidencias/17b-grafana-cpu-memoria-pods.png) |
| 18 | Alertas en Grafana | 6 reglas cargadas (SLO y pods), todas en estado normal | [18](docs/evidencias/18-grafana-alertas.png) |

#### Seguridad: Snyk y SonarQube

Snyk corre en cada push y publica el resumen en la ejecución del CI; en `main` registra el proyecto para monitoreo continuo.

![Resumen de Snyk en el CI](docs/evidencias/11-ci-snyk.png)

![Proyecto en Snyk](docs/evidencias/12-snyk-dashboard.png)

![SonarQube Cloud](docs/evidencias/13-sonarqube.png)

#### Kubernetes y prueba de carga

El script `scripts/levantar-lab.ps1` aplica `k8s/overlays/staging` (los mismos pasos del stage de Jenkins) y corre k6 como pod dentro del clúster contra el Service.

![Pods en Kubernetes](docs/evidencias/14-pods-k8s.png)

![Prueba k6 con los SLO en verde](docs/evidencias/15-k6-slo.png)

#### Monitoreo: Prometheus y Grafana

Prometheus descubre el servicio por el `ServiceMonitor` y lee `/metrics` cada 15 s. El dashboard y las alertas se cargan como código desde `monitoring/`.

![Target UP en Prometheus](docs/evidencias/16-prometheus-targets.png)

![Dashboard de Grafana: servicio](docs/evidencias/17-grafana-dashboard.png)

![Dashboard de Grafana: CPU, memoria y pods](docs/evidencias/17b-grafana-cpu-memoria-pods.png)

![Alertas en Grafana](docs/evidencias/18-grafana-alertas.png)

Informe de seguridad: [docs/informe-seguridad.md](docs/informe-seguridad.md). Documento técnico con flujo, herramientas y reflexión: [docs/documento-tecnico.md](docs/documento-tecnico.md).

## Próximas fases

Infraestructura con Terraform, escalado automático (HPA) y alertas enrutadas al canal del equipo.
