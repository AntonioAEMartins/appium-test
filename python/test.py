from appium import webdriver
from appium.options.ios import XCUITestOptions

options = XCUITestOptions()
options.load_capabilities({
    "platformName": "iOS",
    "automationName": "XCUITest",
    "udid": "00008140-000448C83613001C",
    "deviceName": "Antonio's iPhone",
    "bundleId": "com.apple.Preferences",
    "xcodeOrgId": "U5SDW6Q82B",
    "xcodeSigningId": "Apple Development",
    "updatedWDABundleId": "com.antonio.WebDriverAgentRunner",
    "wdaLaunchTimeout": 60000,
    "showXcodeLog": True
})

driver = webdriver.Remote("http://127.0.0.1:4723", options=options)
print(driver.page_source)
driver.quit()