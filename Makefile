.PHONY: install start dev test docker-build docker-up docker-down

install:
	npm install

start:
	npm start

dev:
	npm run dev

test:
	npm test

docker-build:
	docker build -t service-b:latest .

docker-up:
	./scripts/docker-up.sh

docker-down:
	./scripts/docker-down.sh
