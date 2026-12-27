"""Optional browser regression checks. All provider requests are local fixtures."""
import os
import json
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from functools import partial
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]


def check(browser):
    page = browser.new_page(viewport={"width": 1240, "height": 820}, locale="zh-CN")
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("https://**/*", lambda route: route.abort())
    page.goto(f"http://127.0.0.1:{server.server_port}/")
    find = page.locator

    def click(selector):
        find(selector).first.click()

    # Draft and file ownership when changing agent.
    click("#starters button")
    draft = page.input_value("#input")
    assert draft
    page.set_input_files("#fileInput", {"name": "example.txt", "mimeType": "text/plain", "buffer": b"example"})
    expect(find(".attach-chip")).to_be_visible()
    click(".group:nth-child(2) .pick")
    expect(find("#input")).to_have_value("")
    expect(find(".attach-chip")).to_have_count(0)
    click(".agent .pick")
    expect(find("#input")).to_have_value(draft)
    expect(find(".attach-chip")).to_be_visible()
    click(".rm")

    # Crop a real image, then check persisted profile.
    click("#agentTitle")
    with page.expect_file_chooser() as chooser:
        click("#agAvatarUpload")
    chooser.value.set_files(root / "screenshots/mobile.png")
    click("[data-crop-ok]")
    click("#agOk")
    page.reload()
    expect(find("#agentTitle img")).to_be_visible()
    click("#memoryBtn")
    page.fill("#memory", "Test preference")
    click("#remember")
    click("#modelPickerBtn")
    click("[data-vendor=demo]")
    click("#apiSave")
    page.fill("#input", "计算 (12+8)*3")
    page.dispatch_event("#input", "keydown", {"key": "Enter", "isComposing": True})
    expect(find("#input")).to_have_value("计算 (12+8)*3")
    click("#sendBtn")
    expect(find(".assistant")).to_contain_text("60")
    expect(find(".reply-tools")).to_be_visible()
    with page.expect_download() as download:
        click("#exportBtn")
    assert "60" in download.value.path().read_text(encoding="utf-8")
    expect(find("#sidebar #newChat")).to_have_count(0)
    click(".agent.active .more")
    click(".option:first-child")
    expect(find("#greeting")).to_be_visible()
    click("#historyBtn")
    page.fill("#historySearch", "60")
    click("#history .pick")
    expect(find(".assistant")).to_contain_text("60")
    click("#accountBtn")
    click("#acTabReg")
    page.fill("#acUser", "ui-test")
    page.fill("#acPass", "temporary-test")
    click("#acGo")
    expect(find("#accountBtn")).to_contain_text("ui-test")
    expect(find(".assistant")).to_have_count(0)
    click("#accountBtn")
    click("#acLogout")
    expect(find(".assistant")).to_contain_text("60")
    click("#memoryBtn")
    expect(find("#memory")).to_have_value("Test preference")
    click("#modalClose")

    # Non-destructive actions, pinning, confirmation and undoing appearance changes.
    click("#settingsBtn")
    click('[data-v="dark"]')
    click("#setCancel")
    expect(find("body.dark")).to_have_count(0)
    for name in ("新建分组", "新建 Agent"):
        action = page.get_by_role("button", name=name, exact=True)
        expect(action).to_be_visible()
        assert action.bounding_box()["height"] >= 48
        expect(action.locator("svg")).to_have_count(1)
    click("#newGroupBtn")
    page.fill("#pmInput", "测试分组")
    click("#pmOk")
    expect(find("#tree")).to_contain_text("测试分组")
    click("#newAgentBtn")
    page.fill("#agName", "test bot")
    click("#agOk")
    click(".agent.active .more")
    click(".option:nth-child(3)")
    expect(find(".group").first).to_contain_text("test bot")
    click(".agent.active .more")
    click(".option:nth-child(4)")
    click("#cancel")
    expect(find(".group").first).to_contain_text("test bot")
    click(".agent.active .more")
    click(".option:nth-child(4)")
    click("#remove")
    expect(find("#tree")).not_to_contain_text("test bot")

    # OpenAI-compatible streaming. This dummy endpoint never hits the network.
    requests = []

    def stub(route):
        requests.append(route.request.post_data_json)
        route.fulfill(status=200, content_type="text/event-stream",
                      body='data: {"choices":[{"delta":{"content":"test reply"}}]}\n\ndata: [DONE]\n\n')

    page.route("https://example.org/**", stub)
    click("#modelPickerBtn")
    page.fill("#vendorSearch", "custom")
    click("[data-vendor=custom]")
    page.fill("#apiBase", "https://example.org/v1")
    page.fill("#apiModel", "Test")
    page.fill("#apiKey", "placeholder-local-only")
    click("#apiSave")
    page.fill("#input", "message")
    click("#sendBtn")
    expect(find(".assistant").last).to_contain_text("test reply")
    assert "Test preference" in requests[0]["messages"][0]["content"]
    assert "placeholder-local-only" not in page.evaluate("JSON.stringify(localStorage)")

    page.set_viewport_size({"width": 375, "height": 780})
    click("#expand")
    expect(find("#tree")).to_be_visible()
    click("#fold")
    click("#phoneNew")
    expect(find("#greeting")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    # A mobile room with two distinct providers and a designated editor.
    turns = []

    def respond(route):
        turns.append(route.request.post_data_json)
        reply = {"choices": [{"delta": {"content": f"Contribution-{len(turns)}"}}]}
        route.fulfill(status=200, content_type="text/event-stream",
                      body="data: " + json.dumps(reply) + "\n\ndata: [DONE]\n\n")

    page.route("https://**/*", respond)
    click("#expand")
    click("#newRoom")
    expect(find("#roomSave")).to_be_disabled()
    click("[data-mode=create]")
    find("[data-member]").nth(1).click()
    page.select_option("#lead", index=1)
    page.fill("#roomTitle", "Bookshop")
    click("#roomSave")
    page.fill("#input", "Opening event")
    click("#sendBtn")
    expect(find(".work")).to_contain_text("Contribution-3")
    expect(find(".authored")).to_have_count(3)
    assert [t["model"] for t in turns] == ["Test", "openai-fast", "openai-fast"]
    assert "Test preference" not in str(turns)
    assert "test reply" not in str(turns)
    assert "Contribution-1" in str(turns[1])
    assert all(x in str(turns[2]) for x in ("Contribution-1", "Contribution-2", "主笔"))
    with page.expect_download() as file:
        find(".work + .reply-tools button").last.click()
    assert file.value.path().read_text(encoding="utf-8-sig") == "Contribution-3"
    page.reload()
    expect(find(".work")).to_contain_text("Contribution-3")
    click("#agentTitle")
    click("[data-mode=discuss]")
    page.select_option("#rounds", "2")
    find("#allowMemory").check()
    click("#roomSave")
    page.fill("#input", "Review")
    click("#sendBtn")
    expect(find(".authored").last).to_contain_text("Contribution-7")
    assert "Test preference" in str(turns[3])
    assert "Test preference" not in str(turns[4])
    assert "Contribution-5" in str(turns[5])
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")

    # Stop during a pending request, verify no further turns are queued.
    page.evaluate("""() => {
      window.calls = [];
      window.api.runChat = req => { window.calls.push(req.runId); return Promise.resolve(); };
    }""")
    page.fill("#input", "Stop now")
    click("#sendBtn")
    expect(find("#roomProgress")).to_be_visible()
    click("#stopBtn")
    expect(find("#roomProgress")).to_be_hidden()
    expect(find(".authored").last).to_contain_text("已停止生成")
    assert page.evaluate("window.calls.length") == 1
    assert not errors, errors


if __name__ == "__main__":
    handler = partial(SimpleHTTPRequestHandler, directory=str(root / "web"))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
        try:
            check(browser)
            print("LilGree UI checks passed.")
        finally:
            browser.close()
            server.shutdown()
