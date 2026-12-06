"""Browser test with two simulated Android phones. Usage: python e2e.py URL SIGNATURE_IMAGE OUTDIR"""
import sys, time
from playwright.sync_api import sync_playwright, expect

URL, SIGN, OUT = sys.argv[1:]
CODE = "test-team-code-123"
errors = []

def phone(p, browser, name):
    ctx = browser.new_context(**p.devices["Pixel 7"], accept_downloads=True)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(f"{name}: {e}"))
    page.on("console", lambda m: m.type == "error" and "400" not in m.text and errors.append(f"{name}: {m.text}"))
    page.goto(URL)
    expect(page.get_by_role("button", name="+ New quotation")).to_be_visible()
    return ctx, page

def settings(page, item):
    page.locator("nav").get_by_role("button", name="Settings").click()
    page.get_by_role("button", name=item).first.click()

def share(page, code):
    settings(page, "Team sharing")
    page.get_by_label("Database URL").fill(URL)
    page.get_by_label("Public API key").fill("test-anon-key")
    page.get_by_label("Team code").fill(code)
    page.get_by_role("button", name="Save and sync now").click()

def quotations(page):
    page.locator("nav").get_by_role("button", name="Quotations").click()

def fill_sample(page):
    page.get_by_role("button", name="+ New quotation").click()
    page.get_by_label("Date").fill("2026-11-27")
    page.get_by_label("To", exact=True).fill("ZENUTNA DEVELOPMENT AND REALTY CORPORATION")
    page.get_by_label("Address").fill("9th Floor 5600 Building Osmeña Hiway Corner Arellano St. Palanan, Makati City")
    page.get_by_label("Description").fill("4HP Mitsubishi Heavy Industry Ceiling Concealed Duct Type")
    page.get_by_label("Unit price").fill("194700")
    page.get_by_role("button", name="+ Add item").click()
    page.get_by_label("Description").nth(1).fill("Labor and Materials")
    page.get_by_label("Unit price").nth(1).fill("44000")
    page.get_by_label("One line per task").fill("Mobilization and Preparation Works\nSupply 1 unit of 4HP Mitsubishi Heavy Industry Ceiling Concealed Duct Type\nInstallation and testing the unit")

def download(page, filename):
    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), "page scrolls sideways"
    stray = page.locator("main").inner_text()
    assert "undefined" not in stray and "false" not in stray, stray
    with page.expect_download() as d:
        page.get_by_role("link", name="Download").click()
    d.value.save_as(f"{OUT}/{filename}")
    return d.value.suggested_filename

with sync_playwright() as p:
    browser = p.chromium.launch()
    ca, a = phone(p, browser, "A")
    cb, b = phone(p, browser, "B")

    # wrong team code is refused
    share(a, "wrong-code-000000")
    expect(a.get_by_role("status")).to_contain_text("Wrong team code")
    share(a, CODE)
    expect(a.locator("#status")).to_have_text("Synced")

    # signature with PIN
    settings(a, "Signature")
    a.get_by_label("Signature image").set_input_files(SIGN)
    expect(a.get_by_alt_text("Signature preview")).to_be_visible()
    a.get_by_label("New PIN").fill("4826"); a.get_by_label("Repeat PIN").fill("4826")
    a.get_by_role("button", name="Save signature").click()
    expect(a.get_by_text("A signature is saved on this phone.")).to_be_visible()

    # numbering uses this phone's prefix
    settings(a, "Company")
    a.get_by_label("Show a quotation number").check()
    a.get_by_label("This phone's prefix").fill("jd")
    a.get_by_role("button", name="Save", exact=True).click()
    expect(a.get_by_role("status")).to_contain_text("saved")
    quotations(a); fill_sample(a)
    a.get_by_role("button", name="Check and preview").click(); a.get_by_role("button", name="Save only").click()
    quotations(a)
    expect(a.get_by_text("Q-2026-JD-001")).to_be_visible()
    a.once("dialog", lambda d: d.accept())
    a.get_by_role("button", name="Delete").click(); a.locator("dialog").get_by_role("button", name="Delete").click()
    settings(a, "Company")
    a.get_by_label("Show a quotation number").uncheck()
    a.get_by_role("button", name="Save", exact=True).click()
    quotations(a)

    # validation blocks an empty quotation
    quotations(a)
    a.get_by_role("button", name="+ New quotation").click()
    a.get_by_role("button", name="Check and preview").click()
    expect(a.get_by_role("alert")).to_contain_text("client name")
    quotations(a)

    fill_sample(a)
    a.screenshot(path=f"{OUT}/screen-form.png")
    a.get_by_role("button", name="Check and preview").click()
    a.get_by_role("button", name="Generate PDF").click()
    a.get_by_role("button", name="Yes, add signature").click()
    a.get_by_label("Signature PIN").fill("0000"); a.get_by_role("button", name="Unlock and sign").click()
    expect(a.locator("dialog")).to_contain_text("Wrong PIN")
    a.get_by_label("Signature PIN").fill("4826"); a.get_by_role("button", name="Unlock and sign").click()
    expect(a.get_by_text("(with signature)")).to_be_visible()
    name = download(a, "signed.pdf")
    assert name == "ZENUTNA_DEVELOPMENT_AND_REALTY_CORPORATION_2026-11-27.pdf", name
    a.screenshot(path=f"{OUT}/screen-preview.png")
    a.get_by_role("button", name="Generate PDF").click()
    a.get_by_role("button", name="No, generate without signature").click()
    expect(a.get_by_text("(without signature)")).to_be_visible()
    download(a, "unsigned.pdf")
    expect(a.locator("#status")).to_have_text("Synced")

    # second phone sees it, but never receives the signature
    share(b, CODE)
    expect(b.locator("#status")).to_have_text("Synced")
    quotations(b)
    expect(b.get_by_text("ZENUTNA DEVELOPMENT")).to_have_count(1)
    expect(b.get_by_text("₱238,700.00")).to_be_visible()
    settings(b, "Signature")
    expect(b.get_by_text("No signature on this phone yet.")).to_be_visible()

    # warranty change on B reaches A
    settings(b, "Company")
    b.get_by_label("One line each").fill("14 days parts replacement warranty\n6 months labor warranty")
    b.get_by_role("button", name="Save", exact=True).click()
    expect(b.get_by_role("status")).to_contain_text("saved")
    time.sleep(2)
    share(a, CODE)
    expect(a.get_by_role("status")).to_contain_text("Synced")
    settings(a, "Company")
    expect(a.get_by_label("One line each")).to_have_value("14 days parts replacement warranty\n6 months labor warranty")

    # offline work, then conflicting edits keep both versions
    ca.set_offline(True)
    quotations(a); a.get_by_text("ZENUTNA DEVELOPMENT").click()
    a.get_by_label("Subject").fill("Edited on A")
    a.get_by_role("button", name="Check and preview").click(); a.get_by_role("button", name="Save only").click()
    quotations(b); b.get_by_text("ZENUTNA DEVELOPMENT").click()
    b.get_by_label("Subject").fill("Edited on B")
    b.get_by_role("button", name="Check and preview").click(); b.get_by_role("button", name="Save only").click()
    expect(b.locator("#status")).to_have_text("Synced")
    time.sleep(2)
    ca.set_offline(False)
    quotations(a)
    expect(a.locator("article strong", has_text="(my copy)")).to_have_count(1, timeout=15000)
    expect(a.get_by_text("Edited on A")).to_be_visible()
    expect(a.get_by_text("Edited on B")).to_be_visible()

    # many items, VAT and long text still produce one page
    a.get_by_role("button", name="+ New quotation").click()
    a.get_by_label("Template").select_option("cleaning")
    a.get_by_label("To", exact=True).fill("Stress Test Client")
    for i in range(30):
        if i: a.get_by_role("button", name="+ Add item").click()
        a.get_by_label("Description").nth(i).fill(f"Window type aircon cleaning, unit number {i + 1}, including a long description that has to wrap")
        a.get_by_label("Unit price").nth(i).fill("1234.5")
    a.get_by_label("VAT").select_option("add")
    a.get_by_role("button", name="Check and preview").click()
    expect(a.get_by_text("text is small to fit one page")).to_be_visible()
    a.get_by_role("button", name="Generate PDF").click()
    a.get_by_role("button", name="No, generate without signature").click()
    expect(a.get_by_text("Ready:")).to_be_visible()
    download(a, "stress.pdf")

    # opens with no connection after the first visit
    a.evaluate("navigator.serviceWorker.ready")
    ca.set_offline(True)
    a.reload()
    expect(a.get_by_role("button", name="+ New quotation")).to_be_visible()
    browser.close()

# expected noise from the deliberate wrong code / offline steps
real = [e for e in errors if "Failed to load resource" not in e]
assert not real, real
print("ALL BROWSER TESTS PASSED")
