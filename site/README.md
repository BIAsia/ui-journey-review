# Intro site

The project's introduction, built as a cross-platform review canvas (**46 screens · 92 verified Light/Dark captures · 6 collapsible branches**) with an agent-facing quickstart right on the opening node and in [llms.txt](llms.txt).

```sh
python3 skills/ui-journey-review/scripts/build.py site/journey.json --output dist/site
python3 skills/ui-journey-review/scripts/build.py site/journey.json --serve
```

(In Node projects using the optional npm package, `npx ui-journey-review build site/journey.json --output dist/site` and `npx ui-journey-review preview site/journey.json` work identically.)

`dist/` is not committed; build into a fresh folder before publishing.
