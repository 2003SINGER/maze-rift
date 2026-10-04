# Maze Rift development

This is the canonical source for the course maze game, separate from robotics projects and the Study vault. First read README.md and the relevant module in docs/architecture.md. Requirements and evidence mapping live in docs/assessment.md.

- C++ owns generation/search. server/game.py owns authoritative race state. Browser code renders and sends intentions.
- Do not copy AI conversations or course PDFs into the repository.
- Do not claim 100-device WAN validation from localhost load tests.
- Do not report truncated enumeration as complete; preserve the complete flag.
- Preserve native result allocation/free and thread safety.
- Use feature branches; only scoped project files belong in commits.
- Record actual verification in docs/testing.md and AI collaboration in docs/ai-assistance.md.
- Detailed project state is README.md; Study/LifeOS only link here when lifecycle changes.
