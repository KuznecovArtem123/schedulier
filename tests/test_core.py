import pytest

from app.core import db
from app.main import app, health, lifespan


@pytest.mark.asyncio
async def test_database_session_dependency_closes_session(monkeypatch):
    marker = object()

    class SessionContext:
        closed = False

        async def __aenter__(self):
            return marker

        async def __aexit__(self, *_args):
            self.closed = True

    context = SessionContext()
    monkeypatch.setattr(db, "SessionFactory", lambda: context)

    dependency = db.get_session()
    assert await anext(dependency) is marker
    await dependency.aclose()
    assert context.closed


@pytest.mark.asyncio
async def test_application_lifespan_disposes_engine(monkeypatch):
    class EngineStub:
        disposed = False

        async def dispose(self):
            self.disposed = True

    engine = EngineStub()
    monkeypatch.setattr("app.main.engine", engine)
    async with lifespan(app):
        assert not engine.disposed
    assert engine.disposed


@pytest.mark.asyncio
async def test_health_endpoint(client):
    response = await client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
