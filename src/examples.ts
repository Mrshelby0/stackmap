const webApp = `services:
  backend:
    build: ./backend
    ports: ["8000:8000"]
    depends_on: [db, redis]
  worker:
    build: ./backend
    command: celery -A app worker
    depends_on: [db, redis]
  db:
    image: postgres
    ports: ["5432:5432"]
    environment:
      POSTGRES_PASSWORD: admin123
  redis:
    image: redis
`

const webAppFixed = `services:
  backend:
    build: ./backend
    ports: ["8000:8000"]
    depends_on: &ready
      db: { condition: service_healthy }
      redis: { condition: service_healthy }
  worker:
    build: ./backend
    command: celery -A app worker
    depends_on: *ready
  db:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD}
    volumes: ["db-data:/var/lib/postgresql/data"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
  redis:
    image: redis:7
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s

volumes:
  db-data:
`

const shop = `services:
  gateway:
    image: nginx:1.27
    ports: ["80:80"]
    depends_on: [storefront, api]
  storefront:
    build: ./storefront
    ports: ["3000:3000"]
    environment:
      API_URL: http://api:8000
  api:
    build: ./api
    environment:
      DATABASE_URL: postgres://shop:shop123@db:5432/shop
      REDIS_HOST: redis
      SEARCH_URL: http://search:9200
    depends_on: [db, queue]
  payments:
    build: ./payments
    environment:
      PAYMENT_API_KEY: \${PAYMENT_API_KEY}
    depends_on: [db, queue]
  email-worker:
    build: ./workers
    command: celery -A shop worker -Q email
    depends_on: [queue]
  dashboard:
    image: grafana/grafana:latest
    ports: ["3000:3000"]
    depends_on: [db]
  db:
    image: postgres:16
    volumes: ["db-data:/var/lib/postgresql/data"]
  redis:
    image: redis:7
    ports: ["6379:6379"]
  queue:
    image: rabbitmq:3
  search:
    image: opensearchproject/opensearch:2

volumes:
  db-data:
`

export const EXAMPLES = [
  { name: 'Small web app', source: webApp },
  { name: 'Same app, fixed', source: webAppFixed },
  { name: 'Online shop', source: shop },
]
