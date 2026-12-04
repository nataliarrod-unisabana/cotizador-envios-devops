# Levanta el laboratorio completo en Windows con Docker Desktop (Kubernetes activado) y Helm:
#   app en Kubernetes (staging) + Prometheus + Grafana con el dashboard y las alertas del servicio.
# Hace localmente los mismos pasos de despliegue que el Jenkinsfile.
#
# Uso, desde la raíz del repo en PowerShell:
#   powershell -ExecutionPolicy Bypass -File scripts\levantar-lab.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\levantar-lab.ps1 -SoloCarga   # solo vuelve a generar tráfico
param([switch]$SoloCarga)
$ErrorActionPreference = 'Stop'

function Paso($texto) { Write-Host "`n==> $texto" -ForegroundColor Cyan }
function Ejecutar { & $args[0] $args[1..($args.Count - 1)]; if ($LASTEXITCODE -ne 0) { throw "Falló: $($args -join ' ')" } }

if (-not $SoloCarga) {
  Paso 'Usando el clúster de Docker Desktop'
  Ejecutar kubectl config use-context docker-desktop
  Ejecutar kubectl get nodes

  Paso 'Construyendo la imagen del servicio'
  Ejecutar docker build -t cotizador-envios:local .

  Paso 'Instalando Prometheus + Grafana (kube-prometheus-stack). Tarda 3-5 min la primera vez'
  Ejecutar helm repo add prometheus-community https://prometheus-community.github.io/helm-charts --force-update
  Ejecutar helm upgrade --install monitoring prometheus-community/kube-prometheus-stack `
    --namespace monitoring --create-namespace `
    -f monitoring/values-kube-prometheus-stack.yaml --wait --timeout 10m

  Paso 'Cargando dashboard y alertas del servicio'
  Ejecutar kubectl apply -k monitoring

  Paso 'Desplegando el servicio en staging (igual que el stage de Jenkins)'
  Ejecutar kubectl apply -k k8s/overlays/staging
  Ejecutar kubectl -n cotizador-staging set image deployment/cotizador-envios app=cotizador-envios:local
  Ejecutar kubectl -n cotizador-staging rollout status deployment/cotizador-envios --timeout=120s
  Ejecutar kubectl -n cotizador-staging get pods -o wide
}

Paso 'Generando tráfico con k6 (1 min, SLO p95 < 500 ms y errores < 0,5 %)'
# Se borra un pod k6 que haya quedado de una ejecución anterior
kubectl -n cotizador-staging delete pod k6 --ignore-not-found | Out-Null
Get-Content loadtest/quote.js -Raw | kubectl -n cotizador-staging run k6 -i --rm --restart=Never `
  --image=grafana/k6:0.54.0 --env BASE_URL=http://cotizador-envios -- run -
if ($LASTEXITCODE -ne 0) { Write-Warning 'k6 terminó con error: revisa si se incumplió algún SLO.' }

Paso 'Listo. Abre dos terminales más y deja corriendo:'
Write-Host '  kubectl -n monitoring port-forward svc/monitoring-grafana 3000:80'
Write-Host '      -> http://localhost:3000  (usuario admin / clave admin-lab)'
Write-Host '      -> Dashboards > "Cotizador de envíos: servicio y pods"'
Write-Host '  kubectl -n monitoring port-forward svc/monitoring-kube-prometheus-prometheus 9090:9090'
Write-Host '      -> http://localhost:9090/targets  (cotizador-envios debe estar UP)'
