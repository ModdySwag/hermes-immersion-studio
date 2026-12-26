# Studio 1.3 browser + MCP tests

Optional proof suites for the Full Studio upgrade. The project itself has no Playwright dependency; these need Python with Playwright + Pillow, a running static server at 127.0.0.1:8899 and local API at 127.0.0.1:8898. Run sequentially – never two software-GL browser suites at once.

```powershell
python plugin/tests-v13/test_shader_lab.py      # 18 legs
python plugin/tests-v13/test_fluid_lab.py       # 14 legs
python plugin/tests-v13/test_discover_cmd.py    # 20 legs
python plugin/tests-v13/test_review_build.py    # 14 legs (builds studio-builds/studio-v13-test)
python plugin/tests-v13/test_responsive.py      # 20 legs at 390/768/1024/1280
python plugin/tests-v13/test_reduced.py         # 8 legs with reduced_motion=reduce
python plugin/tests-v13/test_loader_regression.py  # 8 legs: one-shot loader in studio + built page
node plugin/tests-v13/test_loader_deploy_v13.mjs   # 4 legs: deploy_build default vs explicit demo
node plugin/tests-v13/test_mcp_v13.mjs           # fresh stdio MCP process
python plugin/tests-v13/test_live_v13.py          # optional: public moddys.net studio smoke (needs internet)
python plugin/tests-v13/test_live_surfaces_v13.py # optional: live front door, portfolio, downloads audit
```

Screenshots from these optional suites go to `plugin/tests-v13/artifacts/` (ignored/untracked scratch). The shipped documentation images live in `docs/img/studio-v13-*.png`.
