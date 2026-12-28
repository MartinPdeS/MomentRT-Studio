.DEFAULT_GOAL := help

PYTHON ?= $(or $(wildcard $(HOME)/Desktop/GitRepositories/git-repo_venv/bin/python),python3)

.PHONY: help editable quality frontend frontend-check test coverage browser benchmark docs check build readme readme-check release-check

help:
	@echo "Development: editable frontend readme"
	@echo "Checks: check (quality, frontend-check, test, docs), coverage, browser, benchmark, readme-check"
	@echo "Packaging: build release-check"

editable:
	$(PYTHON) -m pip install -e ".[dev,testing,test,docs,release]"
	cd .. && env -u PYTHONPATH $(abspath $(shell command -v $(PYTHON))) -c "import momentrt_studio; print(momentrt_studio.__file__)"
	npm --prefix frontend ci

quality:
	$(PYTHON) -m ruff check momentrt_studio tests tools

frontend:
	npm --prefix frontend test
	npm --prefix frontend run build

frontend-check:
	npm --prefix frontend test -- --assets

test:
	$(PYTHON) -m pytest

coverage:
	$(PYTHON) -m pytest --cov --cov-report=term --cov-report=html --cov-report=xml

browser:
	$(PYTHON) tests/browser_smoke.py

benchmark:
	$(PYTHON) tools/benchmark_matrix.py --min-speedup 1.5

docs:
	$(PYTHON) -m sphinx -W -b html docs build/docs

check: quality frontend-check test docs

build: frontend-check
	$(PYTHON) -m build
	$(PYTHON) -m twine check --strict dist/*

readme:
	$(PYTHON) -m martinpdes_maintenance.cli readme

readme-check:
	$(PYTHON) -m martinpdes_maintenance.cli readme --check

release-check: readme-check
	$(PYTHON) -m martinpdes_maintenance.cli check $(if $(VERSION),--version $(VERSION),)

.PHONY: gallery gallery-check flagships
flagships: frontend
	$(PYTHON) tools/flagships.py
	$(MAKE) frontend

gallery-check:
	$(PYTHON) tools/catalog.py

gallery:
	$(PYTHON) tools/catalog.py --refresh
	npm --prefix frontend run build
	$(PYTHON) tools/preview_gallery.py
	$(PYTHON) tools/study_gallery.py
	$(PYTHON) tools/flagships.py
	$(MAKE) frontend
