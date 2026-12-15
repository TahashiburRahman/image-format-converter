"""Exercise synthetic receipts in an actual unpacked Chromium extension."""
import base64
import json
import re
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

def verify(browser_path, archive_path):
    with tempfile.TemporaryDirectory(prefix="lc-extension-") as temporary:
        root = Path(temporary)
        extension_dir = root / "extension"
        with ZipFile(archive_path) as archive:
            for name in archive.namelist():
                assert not name.startswith("/") and ".." not in Path(name).parts and "\\" not in name
            manifest = json.loads(archive.read("manifest.json"))
            assert manifest["action"]["default_popup"] == "popup.html"
            assert manifest["version"] == "2.5.6"
            assert not manifest.get("background") and "background.js" not in archive.namelist()
            assert manifest.get("permissions") == ["storage"]
            assert manifest.get("optional_permissions") == ["clipboardRead"]
            assert not any(manifest.get(key) for key in ("host_permissions", "optional_host_permissions", "content_scripts"))
            archive.extractall(extension_dir)
        with sync_playwright() as p:
            browser = p.chromium.launch_persistent_context(
                str(root/"profile"), executable_path=None if browser_path=="playwright" else browser_path,
                channel="chromium" if browser_path=="playwright" else None,
                headless=True, ignore_default_args=["--disable-extensions"],
                args=["--no-sandbox", f"--disable-extensions-except={extension_dir}",
                      f"--load-extension={extension_dir}"],
            )
            receipt = browser.new_page()
            receipt.goto("chrome://extensions/")
            extension = receipt.locator("extensions-item").filter(has_text="LocalConvert Receipt Scanner")
            expect(extension).to_have_count(1, timeout=15000)
            extension_id = extension.get_attribute("id")
            assert re.fullmatch(r"[a-p]{32}", extension_id or "")
            base = f"chrome-extension://{extension_id}"
            receipt.goto("about:blank")
            run = browser.new_page()
            run.set_viewport_size({"width":400,"height":550})
            foreign, warning_messages = [], []
            run.add_init_script("""
              Object.defineProperty(window, 'LanguageModel', {
                configurable: true,
                get() { throw new Error('Arrange must not use Chrome LanguageModel'); }
              });
            """)
            run.on("request", lambda request: foreign.append(request.url) if request.url.startswith(("http:", "https:")) else None)
            run.on("pageerror", lambda error: warning_messages.append(str(error)))
            run.on("console", lambda message: warning_messages.append(message.text) if message.type in ("warning", "error") else None)
            run.goto(base + "/popup.html")
            choose = run.get_by_role("button", name="Choose image file")
            expect(choose).to_be_visible()
            assert choose.bounding_box()["height"] >= 42
            choose.focus()
            expect(choose).to_be_focused()
            with run.expect_file_chooser():
                choose.press("Enter")
            snip = run.get_by_role("button", name="Take a screenshot")
            snip.click()
            expect(run.locator("#snip-help")).to_contain_text("Rectangle")
            expect(run.locator("#results")).to_be_hidden()
            assert not foreign
            run.emulate_media(color_scheme="dark")
            assert run.evaluate("getComputedStyle(document.body).color") == "rgb(244, 248, 238)"
            run.emulate_media(color_scheme="light")
            expect(run.locator("#results")).to_be_hidden()
            assert run.evaluate("document.documentElement.scrollWidth") <= 400
            samples = [
                ("ট্রানজেকশন আইডি", "Q7R45T8U", "inline", "#fff"),
                ("ট্রানজেকশন আইডি", "Q7R45T8U", "below", "#fff"),
                ("ট্রানজেকশন আইডি", "LMF9UR7DU5", "hard-below", "#fff"),
                ("Reference Number", "S98427631", "inline", "#125385"),
            ]
            for index, (label, expected, layout, background) in enumerate(samples):
                colour = "#fff" if background != "#fff" else "#171423"
                receipt.set_content(f"""
                <style>body{{margin:0;padding:45px;background:{background};color:{colour};font:28px 'Noto Sans Bengali','DejaVu Sans',sans-serif;}}
                div{{padding:12px;border-bottom:1px solid #85858b}} .inline{{display:flex;justify-content:space-between}} .below,.hard-below{{margin-left:250px}}
                strong{{font-family:Arial,sans-serif}} p{{margin:0}}</style>
                <main><h2>Payment summary</h2><div>Customer 01712345678</div>
                <div>Amount BDT 1,570.00</div><div class="{layout}"><p>{label}</p><strong>{expected}</strong></div>
                <div>Time 11:42 AM<br>15/12/2026</div></main>""")
                receipt.set_viewport_size({"width":800,"height":510})
                png=receipt.screenshot()
                if index == 0:
                    run.evaluate("""encoded => {
                      const bytes = Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0));
                      const clipboardData = new DataTransfer();
                      clipboardData.items.add(new File([bytes], 'receipt-snip.png', {type:'image/png'}));
                      document.dispatchEvent(new ClipboardEvent('paste', {clipboardData, bubbles:true, cancelable:true}));
                    }""", base64.b64encode(png).decode())
                else:
                    run.locator("#image").set_input_files({"name":"synthetic.png","mimeType":"image/png","buffer":png})
                expect(run.locator("#status")).to_have_text(re.compile(r"^Scan complete"), timeout=45000)
                initial = run.input_value("#id")
                proposed = run.locator("#reading-choices button")
                choices = [option.get_attribute("data-value") for option in proposed.all()]
                assert run.locator("#copy-id").is_disabled()
                if len(choices) > 1:
                    assert initial == "", "Reader disagreement must not prefill a winner"
                    expect(run.locator("#match")).to_contain_text("Readers disagreed.")
                    assert len(choices) == len(set(choices)), "Preserve distinct exact readings only"
                if not initial and expected in choices:
                    run.get_by_role("button", name="Use " + expected, exact=True).click()
                    assert run.locator("#copy-id").is_disabled()
                elif layout == "hard-below" and initial != expected:
                    assert run.locator("#id-preview").is_visible()
                    run.locator("#id").fill(expected)
                    print("PASS: a hard-to-read code requires the exact manually entered value.")
                assert run.input_value("#id") == expected, (
                    layout, expected, run.input_value("#id"), run.input_value("#raw"), run.inner_text("#match")
                )
                assert run.locator("#copy-id").is_disabled(), "Copy must require a confirmed review"
                run.locator("#reviewed").check()
                assert run.locator("#copy-id").is_enabled()
                run.locator("#copy-id").click()
                expect(run.locator("#copy-feedback")).to_have_text(
                    re.compile(r"^ID copied\.$|^Clipboard unavailable\."))
                assert run.locator("#text-panel").get_attribute("open") is None
                run.locator("#text-panel > summary").click()
                expect(run.locator("#raw")).to_be_visible()
                assert run.evaluate("document.documentElement.scrollWidth") <= 400
                raw=run.input_value("#raw")
                assert "Customer" in raw
                if layout != "hard-below":
                    assert expected in raw
                run.locator("#arrange").click()
                run.wait_for_selector("#draft", timeout=10000)
                assert expected in run.input_value("#draft") and run.input_value("#raw") == raw
                run.locator("#id").fill(expected+"X")
                assert run.locator("#copy-id").is_disabled()
                expect(run.locator("#copy-feedback")).to_be_hidden()
                if len(choices) > 1:
                    # Selecting another suggestion is an edit, not confirmation.
                    alternative = next(value for value in choices if value != expected)
                    run.get_by_role("button", name="Use " + alternative, exact=True).click()
                    assert run.input_value("#id") == alternative
                    assert run.locator("#copy-id").is_disabled()
                print("PASS", layout, label, expected)
            edited = "Footer text\nট্রানজেকশন আইডি: AbO01lI739\nচার্জ: ৳১২.০০\nপরিমাণ: ৳১,৭৫০.৫০\nতারিখ: ১৫/১২/২০২৬"
            run.locator("#raw").fill(edited)
            run.locator("#arrange").click()
            expect(run.locator("#draft")).to_be_visible(timeout=10000)
            arranged = run.input_value("#draft")
            assert "Fees / charges\nচার্জ: ৳১২.০০" in arranged
            assert "Amount / balance\nপরিমাণ: ৳১,৭৫০.৫০" in arranged
            assert "Date / time\nতারিখ: ১৫/১২/২০২৬" in arranged
            assert "[unconfirmed ID omitted]" in arranged and "AbO01lI739" not in arranged
            assert run.input_value("#raw") == edited
            # Closing/reopening the scanner must not carry sensitive data across popups.
            run.close()
            fresh = browser.new_page()
            fresh.goto(base + "/popup.html")
            expect(fresh.locator("#results")).to_be_hidden()
            assert fresh.input_value("#id") == "" and fresh.input_value("#raw") == ""
            # Native Windows protocol launch is not possible on this Linux runner.
            # Simulate Windows UI and clipboard input, but exercise real popup
            # navigation, extension session storage and subsequent OCR.
            browser.add_init_script("""
              if (!location.search.includes('snip_test')) return;
              Object.defineProperty(navigator,'userAgentData',{configurable:true,value:{platform:'Windows'}});
              window.readCalls=0;
              Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
                read: async () => {
                  window.readCalls++;
                  const encoded = window.fixturePng;
                  if (!encoded) return [{types:['text/plain'],getType(){throw Error('Must not read clipboard text');}}];
                  const bytes=Uint8Array.from(atob(encoded), ch=>ch.charCodeAt(0));
                  return [{types:['image/png'],getType:async()=>new Blob([bytes],{type:'image/png'})}];
                }
              }});
              chrome.permissions.request=async permissions => permissions.permissions[0] === 'clipboardRead';
              chrome.permissions.contains=async () => true;
            """)
            snip_page=browser.new_page()
            snip_page.goto(base+'/popup.html?snip_test')
            snip_page.bring_to_front()
            target=snip_page.get_by_role("link", name="Take a screenshot", exact=True)
            expect(target).to_have_attribute("href", "ms-screenclip://capture/image?rectangle&enabledModes=RectangleSnip")
            # Reveal the guide without initiating a native launch.
            snip_page.evaluate("document.getElementById('snip-help').hidden=false")
            assert snip_page.evaluate('window.readCalls') == 0
            snip_page.get_by_role('button',name='Auto-paste next copied image').click()
            expect(snip_page.locator('#snip-status')).to_contain_text('Auto-paste armed')
            assert snip_page.evaluate('window.readCalls') == 1
            snip_page.close()
            encoded=base64.b64encode(png).decode()
            returned=browser.new_page()
            returned.add_init_script(f'window.fixturePng={json.dumps(encoded)};')
            returned.goto(base+'/popup.html?snip_test')
            returned.bring_to_front()
            expect(returned.locator('#status')).to_have_text(re.compile(r'^Scan complete'),timeout=45000)
            assert returned.evaluate("window.readCalls") == 1
            assert not returned.evaluate("async () => Boolean((await chrome.storage.session.get('nextReceiptSnip')).nextReceiptSnip)")
            expect(returned.locator('#copy-id')).to_be_disabled()
            returned.close()
            print("PASS: next-window clipboard import in one armed session; no clipboard text or second read.")
            assert not foreign, foreign
            known = ("segsearch_max_futile_classifications", "classify_misfit_junk_penalty",
                     "No output language was specified", "there was not an execution config available",
                     "Arrange must not use Chrome LanguageModel")
            assert not [msg for msg in warning_messages if any(key in msg for key in known)], warning_messages
            browser.close()

if __name__ == "__main__":
    verify(sys.argv[1],sys.argv[2])
