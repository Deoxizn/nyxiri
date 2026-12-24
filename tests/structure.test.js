"use strict"

const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")

const root = path.join(__dirname, "..")
const read = (name) => fs.readFileSync(path.join(root, name), "utf8")

test("every NYXIRI-BEGIN block has a matching end", () => {
  const lines = read("Bar.qml").split(/\r?\n/)
  const stack = []
  const seen = new Set()
  for (let i = 0; i < lines.length; i++) {
    const begin = lines[i].match(/NYXIRI-BEGIN\s+([A-Za-z0-9_-]+)/)
    const end = lines[i].match(/NYXIRI-END\s+([A-Za-z0-9_-]+)/)
    if (begin) {
      assert.equal(stack.length, 0, `nested block at line ${i + 1}: ${begin[1]}`)
      stack.push({ name: begin[1], line: i + 1 })
      seen.add(begin[1])
    } else if (end) {
      assert.ok(stack.length > 0, `unmatched end at line ${i + 1}: ${end[1]}`)
      const open = stack.pop()
      assert.equal(open.name, end[1], `block ${open.name} closed as ${end[1]} at line ${i + 1}`)
    }
  }
  assert.deepEqual(stack, [], "unclosed Nyxiri blocks")
  assert.ok(seen.has("nyxiri-config"), "missing config block")
  assert.ok(seen.has("nyxiri-write"), "missing write block")
  assert.ok(seen.has("nyxiri-pill"), "missing pill block")
  assert.ok(seen.has("nyxiri-settings-window"), "missing settings window block")
})

test("BarModel.js is unmodified upstream", () => {
  assert.equal(read("BarModel.js"), read("upstream/BarModel.js"))
})

test("the working bar imports the config module and keeps its entry point", () => {
  const bar = read("Bar.qml")
  assert.match(bar, /import "Nyxiri\.js" as Nyxiri/)
  assert.match(bar, /function writeNyxiri\(patch\)/)
  const manifest = JSON.parse(read("manifest.json"))
  assert.equal(manifest.id, "pizza.dirty.nyxiri")
  assert.deepEqual(manifest.kinds, ["bar"])
  assert.equal(manifest.entryPoints.bar, "Bar.qml")
})

test("the settings window is a PanelWindow and declares its own bar", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  assert.match(settings, /^PanelWindow \{/m)
  assert.match(settings, /property var bar: null/)
})

test("the settings card has a bar-surface opacity slider and a registry fallback for the plugin probe", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  assert.match(settings, /surfaceOpacity/)
  assert.match(settings, /pluginsFromRegistry/)
  assert.match(settings, /probeWatchdog/)
  assert.match(settings, /useRegistryPlugins/)
})

test("the bar background honors the surface opacity setting", () => {
  const bar = read("Bar.qml")
  assert.match(bar, /nyxiri\.pill\.surfaceOpacity/)
})

test("the pill opacity slider is the fill level itself, so 100% means solid", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  // Label above the slider now, not crammed onto one row with it.
  assert.match(settings, /label: "Pill opacity"/)
  assert.match(settings, /component SliderRow: Column/)
  assert.doesNotMatch(settings, /pill\.opacity/)
  const bar = read("Bar.qml")
  // The fill is pre-mixed against the bar surface instead of drawn
  // translucent over the wallpaper, so a pill over a bright patch of
  // wallpaper renders the same as one over dark wallpaper (the
  // workspaces section over the bright planet read as far more
  // transparent than the menu/clock pills at the same fill). At 100%
  // the mix is the pill color itself, so 100% still means solid.
  assert.match(bar, /pillColor\.r \* fillOpacity \+ root\.background\.r/)
  assert.match(bar, /color: fillColor/)
  assert.match(bar, /Border\.flat\(edgeColor, borderWidth\)/)
  // Clear surface (or a transparent bar) keeps the translucent fill:
  // there is no strip there, seeing the wallpaper is the point.
  assert.match(bar, /solidFill: !root\.transparent && !root\.nyxiriClearSurface/)
  assert.match(bar, /Util\.alpha\(pillColor, fillOpacity\)/)
  assert.doesNotMatch(bar, /masterOpacity/)
})

test("section headers are bigger with room under them, and sliders put the label above", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  // SectionLabel is title size now, not caption, with space under it and
  // a full gap above it, so sections read as separate blocks.
  assert.match(settings, /component SectionLabel: Text/)
  assert.match(settings, /font\.pixelSize: Style\.font\.title/)
  assert.match(settings, /bottomPadding: Style\.spacing\.md/)
  assert.match(settings, /topPadding: Style\.space\(16\)/)
  // Sub-headers get the same treatment one step smaller.
  assert.match(settings, /component SubLabel: Text/)
  assert.match(settings, /font\.pixelSize: Style\.font\.body/)
  // Sliders are a SliderRow: label on its own line, slider full width.
  assert.match(settings, /component SliderRow: Column/)
  assert.match(settings, /label: "Background"/)
  assert.match(settings, /label: "Border"/)
  assert.match(settings, /label: "Padding"/)
  // Tab columns breathe instead of packing rows tight: double the old
  // lg spacing, so the gap between sections is twice what it was.
  assert.match(settings, /visible: popup\.tab === "bar"\n\s+width: parent\.width\n\s+spacing: Style\.space\(16\)/)
  assert.match(settings, /visible: popup\.tab === "workspaces"\n\s+width: parent\.width\n\s+spacing: Style\.space\(16\)/)
  assert.match(settings, /visible: popup\.tab === "monitors"\n\s+width: parent\.width\n\s+spacing: Style\.space\(16\)/)
  assert.match(settings, /visible: popup\.tab === "plugins"\n\s+width: parent\.width\n\s+spacing: Style\.space\(16\)/)
})

test("the settings card forces keyboard focus into its text fields on click", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  assert.match(settings, /component FocusField: TextField/)
  assert.match(settings, /forceActiveFocus/)
  assert.doesNotMatch(settings, /            TextField \{/)
})

test("the settings window is a PanelWindow so its text fields take input", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  assert.match(settings, /^PanelWindow \{/m)
  assert.doesNotMatch(settings, /^PopupCard \{/m)
  // A PopupCard is an xdg-popup: it only receives keys after a click
  // routes focus through its parent surface, so the wordmark and image
  // fields showed a blinking cursor and swallowed every key, and no
  // amount of forceActiveFocus fixed it. PanelWindow is a real
  // layer-shell surface with OnDemand keyboard focus, so the fields
  // take input natively.
})

test("text fields commit as you type instead of only on Enter", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  // The field owns its text and only syncs from the saved value when that
  // value changes, so an unrelated layout write can't snap in-progress
  // typing back to the last saved value (the wordmark/image hit-or-miss).
  assert.match(settings, /property string settingText/)
  assert.match(settings, /onSettingTextChanged:/)
  // A debounced commit after the last keystroke, plus an immediate commit
  // on Enter or focus loss, so closing the card can't lose the edit.
  assert.match(settings, /signal commit\(string value\)/)
  assert.match(settings, /commitTimer\.restart\(\)/)
  assert.match(settings, /onEditingFinished: commitNow\(\)/)
  // Every text field uses the new contract, no bound `text:` left.
  assert.match(settings, /settingText: popup\.menuSetting\("wordmark", "Nyxiri"\)/)
  assert.match(settings, /settingText: popup\.menuSetting\("iconSource", ""\)/)
  assert.match(settings, /settingText: popup\.pill\.customColor/)
  assert.match(settings, /onCommit: function\(value\) \{ popup\.setMenu\(\{ wordmark: value \}\) \}/)
  assert.match(settings, /onCommit: function\(value\) \{ popup\.setMenu\(\{ iconSource: value \}\) \}/)
  assert.doesNotMatch(settings, /text: popup\.menuSetting\(/)
  assert.doesNotMatch(settings, /text: popup\.pill\.customColor/)
  assert.doesNotMatch(settings, /onEditingFinished: popup\.setMenu\(/)
})

test("the menu wordmark has presets above the custom field", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  // Presets are one-tap fills of the same field: the widget renders every
  // wordmark uppercased with wide letterspacing, so the presets are canned
  // strings, not image assets.
  assert.match(settings, /text: "Wordmark"/)
  assert.match(settings, /\{ value: "Arch", label: "Arch" \}/)
  assert.match(settings, /\{ value: "Hyprland", label: "Hyprland" \}/)
  assert.match(settings, /\{ value: "Nyxiri", label: "Nyxiri" \}/)
  assert.match(settings, /\{ value: "Omarchy", label: "Omarchy" \}/)
  assert.match(settings, /onClicked: popup\.setMenu\(\{ wordmark: modelData\.value \}\)/)
  assert.match(settings, /String\(popup\.menuSetting\("wordmark", "Nyxiri"\)\)\.toUpperCase\(\)/)
})

test("the menu trigger uses choice rows, not dropdowns", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  // Dropdown popups are clipped by the card's window, so the Custom
  // option never showed, and their clicks clear the card's focus grab,
  // so picking an option closed the card. Choice rows have neither
  // problem, same as Mode and Style.
  assert.match(settings, /text: "Icon mode"/)
  assert.match(settings, /\{ value: "wordmark", label: "Wordmark" \}/)
  assert.match(settings, /onClicked: popup\.setMenu\(\{ iconMode: modelData\.value \}\)/)
  assert.match(settings, /text: "Glyph"/)
  assert.match(settings, /\{ value: "custom", label: "Custom" \}/)
  assert.match(settings, /onClicked: popup\.setMenu\(\{ glyph: modelData\.value \}\)/)
  assert.doesNotMatch(settings, /onChanged: function\(value\) \{ popup\.setMenu\(\{ iconMode: value \}\) \}/)
  assert.doesNotMatch(settings, /onChanged: function\(value\) \{ popup\.setMenu\(\{ glyph: value \}\) \}/)
})

test("the Menu tab edits shell.json menu.width, shows it, and resets to default", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  const bar = read("Bar.qml")
  assert.match(settings, /text: "MENU WIDTH"/)
  assert.match(settings, /label: "Menu width"/)
  assert.match(settings, /value: popup\.bar\.menuWidth/)
  assert.match(settings, /minimum: Nyxiri\.MENU_WIDTH_MIN/)
  assert.match(settings, /maximum: Nyxiri\.MENU_WIDTH_MAX/)
  assert.match(settings, /valueText: popup\.bar\.menuWidth \+ "px"/)
  assert.match(settings, /onReleased: function\(value\) \{ popup\.setMenuWidth\(value\) \}/)
  assert.match(settings, /text: "Reset to default"/)
  assert.match(settings, /onClicked: popup\.resetMenuWidth\(\)/)
  assert.match(settings, /function setMenuWidth\(value\) \{\n\s+popup\.bar\.writeMenuWidth\(value\)\n\s+\}/)
  assert.match(bar, /readonly property int defaultMenuWidth: Nyxiri\.MENU_WIDTH_DEFAULT/)
  assert.match(bar, /function writeMenuWidth\(value\)/)
  const writeWidth = bar.slice(bar.indexOf("function writeMenuWidth"), bar.indexOf("// NYXIRI-END nyxiri-config"))
  assert.match(writeWidth, /Nyxiri\.shellConfigWithMenuWidth\(nyxiriShellConfigFile\.text\(\), value\)/)
  assert.match(writeWidth, /nyxiriShellConfigFile\.setText\(edited\.text\)/)
  assert.doesNotMatch(writeWidth, /mutateShellConfig/)
  assert.match(bar, /path: root\.hexciriConfigDir \+ "\/shell\.json"/)
  assert.match(bar, /watchChanges: true/)
  assert.match(bar, /atomicWrites: true/)
  assert.match(bar, /onLoaded: root\.loadShellConfig\(text\(\)\)/)
  assert.match(bar, /onFileChanged: reload\(\)/)
})

test("the settings card shows a scrollbar when a tab overflows", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  assert.match(settings, /id: scrollArea/)
  assert.match(settings, /width: parent\.width - Style\.space\(10\)/)
  assert.match(settings, /width: scrollArea\.width/)
  assert.match(settings, /id: scrollBar/)
  assert.match(settings, /visible: scrollArea\.contentHeight > viewport\.height/)
  assert.match(settings, /thumbHeight/)
  assert.match(settings, /onPressed: function\(mouse\) \{ scrollBar\.scrollTo\(mouse\.y\) \}/)
})

test("the plugins tab shows a row for every plugin even when kinds are unknown", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  assert.match(settings, /rowShown/)
  assert.match(settings, /kindList\(modelData\)\.length === 0/)
  assert.match(settings, /plugins\.length \+ " plugins · " \+ popup\.activePlugins \+ " active · " \+ \(popup\.plugins\.length - popup\.activePlugins\) \+ " disabled"/)
})

test("the plugins tab sorts active plugins first, then disabled, each alphabetical", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  assert.match(settings, /readonly property var sortedPlugins/)
  // One Repeater whose model switches on the sub-tab; both lists feed it.
  assert.match(settings, /model: popup\.pluginGroup === "active" \? popup\.activePluginList : popup\.disabledPluginList/)
  assert.doesNotMatch(settings, /model: popup\.sortedPlugins/)
  assert.match(settings, /var ae = a\.enabled === true \? 0 : 1/)
  assert.match(settings, /String\(a\.name \|\| a\.id \|\| ""\)\.toLowerCase\(\)/)
})

test("the bar exposes the workspaces widget's settings like the menu's", () => {
  const bar = read("Bar.qml")
  assert.match(bar, /function nyxiriWorkspacesEntryKey\(\)/)
  assert.match(bar, /function nyxiriWorkspacesSetting\(name, fallback\)/)
  assert.match(bar, /nyxiriWorkspacesAvailable: nyxiriWorkspacesEntryKey\(\) !== ""/)
  assert.match(bar, /function writeWorkspacesSettings\(patch\)/)
  assert.match(bar, /updateEntryInline\("pizza\.dirty\.nyxiri-workspaces", next\)/)
})

test("the bar api no longer carries the removed center reveal properties", () => {
  const bar = read("Bar.qml")
  // Upstream c149add removed centerSectionRevealHeld and
  // _centerHoverRevealSuppressed from PluginBarApi; assigning them throws
  // and aborts the api wiring, so no widget gets settings or clicks.
  assert.doesNotMatch(bar, /api\.centerSectionRevealHeld/)
  assert.doesNotMatch(bar, /api\._centerHoverRevealSuppressed/)
  assert.doesNotMatch(bar, /_setCenterHoverRevealSuppressed/)
  // The same commit tells widgets in the tray drawer outright.
  assert.match(bar, /property bool inTraySection: false/)
  assert.match(bar, /inTraySection = owner\.region === "tray"/)
  assert.match(bar, /if \("inTraySection" in target\) target\.inTraySection = inTraySection/)
})

test("the settings card probe cleanup uses the bare watchdog id", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  // The watchdog timer is nested, so popup.probeWatchdog does not resolve;
  // the bare id is the one that works (as the other two uses already do).
  assert.doesNotMatch(settings, /popup\.probeWatchdog/)
  assert.match(settings, /probeWatchdog\.running = false/)
})

test("the settings card offers workspaces mode and hide-empty controls", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  assert.match(settings, /text: "WORKSPACES"/)
  assert.match(settings, /workspacesSetting\("mode", "10"\)/)
  assert.match(settings, /value: "active", label: "Active only"/)
  assert.match(settings, /workspacesSetting\("hideEmpty", false\)/)
  assert.match(settings, /setWorkspaces\(\{ hideEmpty: !checked \}\)/)
  assert.match(settings, /popup\.bar\.nyxiriWorkspacesAvailable/)
})

test("the settings card has a workspaces tab with a marker style picker", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  assert.match(settings, /\{ value: "workspaces", label: "Workspaces" \}/)
  assert.match(settings, /visible: popup\.tab === "workspaces"/)
  // Choice rows, not dropdowns: a dropdown popup is clipped by this card's
  // window, so the last style option fell off the bottom edge.
  assert.match(settings, /popup\.workspacesSetting\("mode", "10"\) === modelData\.value/)
  assert.match(settings, /popup\.setWorkspaces\(\{ mode: modelData\.value \}\)/)
  assert.match(settings, /popup\.workspacesSetting\("style", "numbers"\) === modelData\.value/)
  assert.match(settings, /popup\.setWorkspaces\(\{ style: modelData\.value \}\)/)
  assert.match(settings, /\{ value: "dots", label: "Dots" \}/)
  assert.match(settings, /\{ value: "magic", label: "Magic" \}/)
  assert.match(settings, /\{ value: "default", label: "Default" \}/)
  assert.match(settings, /\{ value: "aurora", label: "Aurora" \}/)
  assert.match(settings, /\{ value: "apps", label: "Apps" \}/)
  // Eight styles no longer fit one row, so the style picker wraps.
  assert.match(settings, /\/\/ Eight styles no longer fit one row, so this one wraps/)
  // The icon size slider only shows for the Apps style, and writes back
  // through the workspaces settings.
  assert.match(settings, /visible: popup\.bar\.nyxiriWorkspacesAvailable && popup\.workspacesSetting\("style", "numbers"\) === "apps"/)
  assert.match(settings, /label: "App icon size"/)
  assert.match(settings, /popup\.workspacesSetting\("iconSize", 16\)/)
  assert.match(settings, /popup\.setWorkspaces\(\{ iconSize: value \}\)/)
  assert.doesNotMatch(settings, /setWorkspaces\(\{ mode: value \}\)/)
  assert.doesNotMatch(settings, /setWorkspaces\(\{ style: value \}\)/)
})

test("the settings card has a classic workspaces toggle and a per-monitor ranges field", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  // The mode is Hyprland state, not a widget setting: the card asks the
  // workspaces plugin's bin/mode, through bash (pushes land mode 644).
  assert.match(settings, /pizza\.dirty\.nyxiri-workspaces\/bin\/mode/)
  assert.match(settings, /\["bash", popup\.classicModeScript, "status"\]/)
  assert.match(settings, /\["bash", popup\.classicModeScript, classic \? "classic" : "4\.5"\]/)
  assert.match(settings, /label: "Classic workspaces"/)
  assert.match(settings, /onClicked: popup\.switchClassic\(!checked\)/)
  assert.match(settings, /refreshClassicMode\(\)/)
  // The ranges field only shows while classic is on, and writes back
  // through the workspaces settings like every other field.
  assert.match(settings, /visible: popup\.bar\.nyxiriWorkspacesAvailable && popup\.classicMode/)
  assert.match(settings, /text: "Workspaces per monitor"/)
  assert.match(settings, /placeholderText: "DP-1:1-5,HDMI-A-1:6-10"/)
  assert.match(settings, /popup\.workspacesSetting\("ranges", ""\)/)
  assert.match(settings, /popup\.setWorkspaces\(\{ ranges: value \}\)/)
  // In classic with a range set, the ranges decide how many show, so
  // Ten vs Five is a no-op: a hint under Mode says the modes are really
  // a 4.5 thing. Without a range, Mode still sets the count, so the
  // hint stays hidden.
  assert.match(settings, /text: "Modes really only for 4\.5"/)
  assert.match(settings, /visible: popup\.bar\.nyxiriWorkspacesAvailable && popup\.classicMode && popup\.workspacesSetting\("ranges", ""\) !== ""/)
  // Hide empty is a no-op while Mode is Active only (Active already
  // shows just the focused workspace), so the toggle greys out there
  // and says why instead of silently doing nothing.
  assert.match(settings, /label: "Hide empty workspaces"/)
  assert.match(settings, /enabled: popup\.workspacesSetting\("mode", "10"\) !== "active"/)
  assert.match(settings, /description: popup\.workspacesSetting\("mode", "10"\) === "active" \? "Does nothing while Mode is Active only" : "Drops workspaces with no windows; the focused one always stays"/)
})

test("the settings card has a weather secondary-location field", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  const bar = read("Bar.qml")
  // The card reads/writes pizza.dirty.weather's layout entry the same way it
  // does the menu and workspaces entries, only when the widget is on
  // the bar.
  assert.match(bar, /Nyxiri\.baseWidgetId\(key\) === "pizza\.dirty\.weather"/)
  assert.match(bar, /function nyxiriWeatherSetting\(name, fallback\)/)
  assert.match(bar, /nyxiriWeatherAvailable: nyxiriWeatherEntryKey\(\) !== ""/)
  assert.match(bar, /function writeWeatherSettings\(patch\)/)
  assert.match(bar, /shell\.updateEntryInline\("pizza\.dirty\.weather", next\)/)
  assert.match(settings, /function weatherSetting\(name, fallback\)/)
  assert.match(settings, /function setWeather\(patch\)/)
  // The field lives in the Appearance tab's WEATHER section, commits the
  // raw string (a name or "lat,lon"), and explains itself.
  assert.match(settings, /text: "WEATHER"/)
  assert.match(settings, /text: "Secondary location"/)
  assert.match(settings, /placeholderText: "Tucson"/)
  assert.match(settings, /popup\.weatherSetting\("secondaryLocation", ""\)/)
  assert.match(settings, /popup\.setWeather\(\{ secondaryLocation: value \}\)/)
  assert.match(settings, /A second city shown under the main forecast/)
})

test("the settings card has a cycle-layout-on-click toggle", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  // Clicking the focused workspace cycles tiling / scrolling / floating;
  // the toggle turns that off, so a double-click to focus a workspace
  // can't change the layout. Same string-"true" read as hideEmpty, on
  // by default.
  assert.match(settings, /label: "Cycle layout on click"/)
  assert.match(settings, /popup\.workspacesSetting\("cycleLayoutOnClick", true\)/)
  assert.match(settings, /popup\.workspacesSetting\("cycleLayoutOnClick", true\) === "true"/)
  assert.match(settings, /popup\.setWorkspaces\(\{ cycleLayoutOnClick: !checked \}\)/)
  assert.match(settings, /switches tiling, scrolling, floating/)
})

test("upstream snapshots are present", () => {
  for (const name of ["upstream/Bar.qml", "upstream/BarModel.js", "upstream/bar-manifest.json"]) {
    assert.ok(fs.existsSync(path.join(root, name)), name)
  }
})

test("the all-in-one installer covers the suite, cats optional, wallcraft out", () => {
  const install = read("scripts/install-all.sh")
  // Core: the bar and the widgets that belong to it.
  for (const id of ["pizza.dirty.nyxiri", "pizza.dirty.nyxiri-menu", "pizza.dirty.nyxiri-workspaces", "pizza.dirty.clock", "pizza.dirty.weather", "pizza.dirty.arch-updates"]) {
    assert.match(install, new RegExp("add_plugin " + id.replace(".", "\\.") + " https://github.com/Deoxizn/"))
  }
  // Cats are opt-in behind --with-cats, never installed by default.
  assert.match(install, /--with-cats\) with_cats=1/)
  assert.match(install, /if \(\( with_cats \)\)/)
  assert.match(install, /add_plugin pizza\.dirty\.cpurr/)
  assert.match(install, /add_plugin pizza\.dirty\.bongocat/)
  // Wallcraft is independent (its settings work without the bar), so it
  // is not installed here and is not mentioned at all.
  assert.doesNotMatch(install, /add_plugin pizza\.dirty\.wallcraft/)
  assert.doesNotMatch(install, /wallcraft/i)
  // Non-interactive: git clone + hexciri plugin enable runs with no
  // prompts, so the script is safe to run off GitHub with
  // bash <(curl ...). Already-installed plugins are skipped, never
  // removed. Menu goes on the bar before workspaces.
  assert.match(install, /git clone --branch nyx -- "\$url" "\$PLUGINS_DIR\/\$id"/)
  assert.match(install, /hexciri plugin enable "\$id"/)
  assert.match(install, /already installed, skipping/)
  assert.match(install, /hexciri bar use pizza\.dirty\.nyxiri/)
  assert.ok(install.indexOf('put pizza.dirty.nyxiri-menu left') < install.indexOf('put pizza.dirty.nyxiri-workspaces left'))
  assert.match(install, /hexciri restart shell/)
})

test("the README lists the installer and every plugin in the suite", () => {
  const readme = read("README.md")
  // The all-in-one installer is the install method.
  assert.match(readme, /scripts\/install-all\.sh/)
  assert.match(readme, /--with-cats/)
  // Every plugin the suite now includes, linked to its repo by its short
  // app id, not described in its own section: the details live in that
  // plugin's own README.
  for (const [id, repo] of [
    ["pizza.dirty.nyxiri", "Deoxizn/nyxiri"],
    ["pizza.dirty.nyxiri-menu", "Deoxizn/nyxiri-menu"],
    ["pizza.dirty.nyxiri-workspaces", "Deoxizn/nyxiri-workspaces"],
    ["pizza.dirty.clock", "Deoxizn/omarchy-clock"],
    ["pizza.dirty.weather", "Deoxizn/omarchy-weather"],
    ["pizza.dirty.arch-updates", "Deoxizn/Arch-Updates"],
    ["pizza.dirty.cpurr", "Deoxizn/omarchy-cpurr"],
    ["pizza.dirty.bongocat", "Deoxizn/omarchy-bongocat"],
  ]) {
    const short = id.substring(id.lastIndexOf(".") + 1)
    assert.match(readme, new RegExp("\\[\\*\\*" + short.replace(".", "\\.") + "\\*\\*\\]\\(https://github.com/" + repo + "\\)"))
    assert.doesNotMatch(readme, new RegExp("\\[\\*\\*" + id.replace(".", "\\.") + "\\*\\*\\]\\(https://github.com/" + repo + "\\)"))
  }
  for (const heading of ["## Clock widget", "## Weather widget", "## Arch updates widget", "## Cat widgets"]) {
    assert.doesNotMatch(readme, new RegExp(heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
  }
  // Wallcraft is called out as a separate, independent install.
  assert.match(readme, /pizza\.dirty\.wallcraft/)
  assert.match(readme, /not included/)
})

test("the installer migrates old devi./deoxizn. ids to pizza.dirty. without a reinstall", () => {
  const install = read("scripts/install-all.sh")
  // A migrate step runs before any install, renaming the plugin dirs in
  // place for every old id, both prefixes.
  assert.match(install, /migrate_ids/)
  for (const pair of [
    ["devi.nyxiri", "pizza.dirty.nyxiri"],
    ["devi.nyxiri-menu", "pizza.dirty.nyxiri-menu"],
    ["devi.nyxiri-workspaces", "pizza.dirty.nyxiri-workspaces"],
    ["deoxizn.clock", "pizza.dirty.clock"],
    ["devi.weather", "pizza.dirty.weather"],
    ["devi.arch-updates", "pizza.dirty.arch-updates"],
    ["deoxizn.cpurr", "pizza.dirty.cpurr"],
    ["deoxizn.bongocat", "pizza.dirty.bongocat"],
    // No wallcraft pair: wallcraft is independent and left out of the
    // installer entirely, so there is nothing to migrate here.
  ]) {
    assert.match(install, new RegExp("migrate_one " + pair[0].replace(/\./g, "\\.") + " " + pair[1].replace(/\./g, "\\.")))
  }
  // The clock's config and cache dirs move to the new id.
  assert.match(install, /\.config\/deoxizn\.clock/)
  assert.match(install, /\.config\/pizza\.dirty\.clock/)
  assert.match(install, /\.cache\/deoxizn\.clock/)
  assert.match(install, /\.cache\/pizza\.dirty\.clock/)
  // shell.json layout entries are re-keyed (string or object id), bar.id
  // is updated, and the bar's own bar.nyxiri key is untouched: it is not
  // id-derived, the host hands the whole bar object and the bar reads
  // the nyxiri key in it.
  assert.match(install, /shell\.json/)
  assert.match(install, /bar\.get\("id"\) in mapping/)
  assert.doesNotMatch(install, /bar\.nyxiri.*pizza\.dirty\.nyxiri/)
  // A rename never clobbers an existing new-id dir.
  assert.match(install, /both old and new ids installed, leaving/)
})

test("the manifest id is pizza.dirty.nyxiri", () => {
  const manifest = JSON.parse(read("manifest.json"))
  assert.equal(manifest.id, "pizza.dirty.nyxiri")
})

test("the installer fixes stale installed manifest ids and restarts before the bar use", () => {
  const install = read("scripts/install-all.sh")
  // The catalog reads manifest.id, not the directory name, so a renamed
  // dir alone still shows up under the old id. The installer updates the
  // id inside each installed manifest too.
  assert.match(install, /fix_manifest_id/)
  assert.match(install, /jq --arg id "\$new" '\.id = \$id'/)
  // The manifest path is assigned on its own line, not inside the same
  // `local` statement: bash expands every word in a `local` before
  // assigning any of them, so $new there would read the outer value.
  assert.match(install, /manifest="\$PLUGINS_DIR\/\$new\/manifest\.json"/)
  assert.doesNotMatch(install, /local old="\$1" new="\$2" manifest=/)
  // The shell only learns the new ids by rescanning, so the restart
  // happens before the bar use and the puts, not after.
  assert.ok(install.indexOf("hexciri restart shell") < install.indexOf("hexciri bar use pizza.dirty.nyxiri"))
  assert.doesNotMatch(install, /put pizza\.dirty\.bongocat center\n\nhexciri restart shell/)
})

test("the monitors tab shows the short app id, not the full plugin id", () => {
  const nyxiri = read("Nyxiri.js")
  // Display-only helper: full id stays what rules store and match.
  assert.match(nyxiri, /function shortWidgetId\(key\)/)
  assert.match(nyxiri, /shortWidgetId: shortWidgetId/)
  const settings = read("NyxiriSettingsWindow.qml")
  assert.match(settings, /text: Nyxiri\.shortWidgetId\(modelData\)/)
  // Selection and toggling still use the full layout key.
  assert.match(settings, /selected: popup\.ruleContains\(monitorCard\.monitorName, modelData\)/)
  assert.match(settings, /onClicked: popup\.toggleRule\(monitorCard\.monitorName, modelData\)/)
})

test("the Widgets tab is now the Plugins tab, with Active and Disabled sub-tabs", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  // Tab renamed.
  assert.match(settings, /\{ value: "plugins", label: "Plugins" \}/)
  assert.doesNotMatch(settings, /\{ value: "widgets", label: "Widgets" \}/)
  assert.match(settings, /visible: popup\.tab === "plugins"/)
  assert.doesNotMatch(settings, /popup\.tab === "widgets"/)
  // The tab validates the new value.
  assert.match(read("Bar.qml"), /\["bar", "menu", "weather", "monitors", "workspaces", "system", "calendar", "plugins"\]/)
  // Active / Disabled are sub-tabs now, not stacked groups: each group is
  // its own model from the sorted list, and only the picked one shows.
  assert.match(settings, /activePluginList: popup\.sortedPlugins\.filter\(function\(p\) \{ return p\.enabled === true \}\)/)
  assert.match(settings, /disabledPluginList: popup\.sortedPlugins\.filter\(function\(p\) \{ return p\.enabled !== true \}\)/)
  assert.match(settings, /property string pluginGroup: "active"/)
  assert.match(settings, /selected: popup\.pluginGroup === "active"/)
  assert.match(settings, /selected: popup\.pluginGroup === "disabled"/)
  assert.match(settings, /onClicked: popup\.pluginGroup = "active"/)
  assert.match(settings, /onClicked: popup\.pluginGroup = "disabled"/)
  // One Repeater, model switches on the sub-tab. A `visible` gate on a
  // Repeater does not hide its delegates (they belong to the parent
  // Column), which is why Disabled showed the wrong rows.
  assert.match(settings, /model: popup\.pluginGroup === "active" \? popup\.activePluginList : popup\.disabledPluginList/)
  assert.doesNotMatch(settings, /visible: popup\.pluginGroup === "active"/)
  assert.doesNotMatch(settings, /visible: popup\.pluginGroup === "disabled"/)
  assert.doesNotMatch(settings, /text: "ACTIVE"/)
  assert.doesNotMatch(settings, /text: "DISABLED"/)
  // One shared row component, not two copies of the delegate.
  assert.match(settings, /component PluginRow: Column/)
  assert.match(settings, /delegate: PluginRow \{\}/)
  // The count line sits above the sub-tabs, with the disabled total.
  assert.match(settings, /plugins\.length \+ " plugins · " \+ popup\.activePlugins \+ " active · " \+ \(popup\.plugins\.length - popup\.activePlugins\) \+ " disabled"/)
})

test("the settings window hides tabs and sections for plugins that are not installed", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  // hasPlugin: installed and enabled, matched by id or pluginId through
  // baseWidgetId (registry keys can carry a "#n" suffix). A disabled
  // plugin counts as absent: its widget is not on the bar, so its
  // settings are dead.
  assert.match(settings, /function hasPlugin\(id\)/)
  assert.match(settings, /Nyxiri\.baseWidgetId\(p\.id\) === wanted/)
  assert.match(settings, /Nyxiri\.baseWidgetId\(p\.pluginId\) === wanted/)
  assert.match(settings, /p\.enabled !== true/)
  // The probe is only evidence once it has completed successfully. While
  // it is loading, errored, or came back empty, nothing is hidden, so the
  // Workspaces tab never flashes away on first open.
  assert.match(settings, /readonly property bool probeSettled: !popup\.pluginsLoading && popup\.pluginProbeError === "" && popup\.plugins\.length > 0/)
  assert.match(settings, /readonly property bool showWorkspacesTab: !probeSettled \|\| hasPlugin\("pizza\.dirty\.nyxiri-workspaces"\)/)
  assert.match(settings, /readonly property bool showMenuTab: !probeSettled \|\| hasPlugin\("pizza\.dirty\.nyxiri-menu"\)/)
  assert.match(settings, /readonly property bool showWeatherTab: !probeSettled \|\| hasPlugin\("pizza\.dirty\.weather"\)/)
  assert.match(settings, /readonly property bool showCalendarTab: !probeSettled \|\| hasPlugin\("pizza\.dirty\.clock"\)/)
  // The sidebar model is conditional: a plugin's tab only when it is
  // there. Bar, Monitor Bars, and Plugins are always present.
  assert.match(settings, /readonly property var sidebarTabs:/)
  assert.match(settings, /model: popup\.sidebarTabs/)
  assert.match(settings, /if \(showWorkspacesTab\) tabs\.push\(\{ value: "workspaces", label: "Workspaces" \}\)/)
  assert.match(settings, /if \(showMenuTab\) tabs\.push\(\{ value: "menu", label: "Menu" \}\)/)
  assert.match(settings, /if \(showWeatherTab\) tabs\.push\(\{ value: "weather", label: "Weather" \}\)/)
  assert.match(settings, /if \(showCalendarTab\) tabs\.push\(\{ value: "calendar", label: "Calendar" \}\)/)
  // The Menu Trigger section is now its own tab: the column shows when
  // the menu plugin is installed, and the controls inside only when its
  // trigger is on the bar, with a not-on-the-bar line instead of a gap.
  assert.match(settings, /visible: popup\.tab === "menu"/)
  assert.match(settings, /text: "MENU TRIGGER"/)
  assert.match(settings, /text: "Add the Menu widget to the bar to change these\."/)
  assert.doesNotMatch(settings, /showMenuTrigger/)
  // A tab whose plugin is not installed (or got disabled while the window
  // is open) falls back to Bar, checked both when the tab changes
  // and when the probe settles. "appearance" is the old Bar tab id and
  // still lands on Bar.
  assert.match(settings, /function ensureVisibleTab\(\)/)
  assert.match(settings, /if \(tab === "workspaces" && probeSettled && !hasPlugin\("pizza\.dirty\.nyxiri-workspaces"\)\) tab = "bar"/)
  assert.match(settings, /if \(tab === "appearance"\) tab = "bar"/)
  assert.match(settings, /ensureVisibleTab\(\)/)
  assert.match(settings, /onProbeSettledChanged: ensureVisibleTab\(\)/)
})

test("the settings window has a System tab for the Arch Updates widget", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  const bar = read("Bar.qml")
  // Gating mirrors Workspaces: shown while the probe has not settled, and
  // once settled only when pizza.dirty.arch-updates is installed and enabled.
  assert.match(settings, /readonly property bool showSystemTab: !probeSettled \|\| hasPlugin\("pizza\.dirty\.arch-updates"\)/)
  // Sidebar order is A-Z by label: bar, calendar-if-shown,
  // menu-if-shown, monitors, plugins, system-if-shown,
  // weather-if-shown, workspaces-if-shown.
  assert.match(settings, /if \(showSystemTab\) tabs\.push\(\{ value: "system", label: "System Updater" \}\)/)
  assert.ok(
    settings.indexOf('tabs.push({ value: "plugins", label: "Plugins" })')
      < settings.indexOf('if (showSystemTab) tabs.push({ value: "system", label: "System Updater" })')
      && settings.indexOf('if (showSystemTab) tabs.push({ value: "system", label: "System Updater" })')
      < settings.indexOf('if (showWeatherTab) tabs.push({ value: "weather", label: "Weather" })'),
    "system sits between plugins and weather in sidebarTabs"
  )
  // A hidden System tab falls back to Bar, like Workspaces.
  assert.match(settings, /function ensureVisibleTab\(\)/)
  assert.match(settings, /if \(tab === "system" && probeSettled && !hasPlugin\("pizza\.dirty\.arch-updates"\)\) tab = "bar"/)
  // Helpers mirror workspacesSetting/setWorkspaces, backed by the bar.
  assert.match(settings, /function systemSetting\(name, fallback\)/)
  assert.match(settings, /function setSystem\(patch\)/)
  assert.match(settings, /popup\.bar\.nyxiriSystemSetting\(name, fallback\)/)
  assert.match(settings, /popup\.bar\.writeSystemSettings\(patch\)/)
  // The tab itself, placed between Workspaces and Monitors.
  assert.match(settings, /visible: popup\.tab === "system"\n\s+width: parent\.width\n\s+spacing: Style\.space\(16\)/)
  assert.ok(
    settings.indexOf('visible: popup.tab === "workspaces"')
      < settings.indexOf('visible: popup.tab === "system"')
      && settings.indexOf('visible: popup.tab === "system"')
      < settings.indexOf('visible: popup.tab === "monitors"'),
    "system tab column sits between workspaces and monitors"
  )
  assert.match(settings, /text: "SYSTEM UPDATER"/)
  // Refresh interval: 300-7200s, step 300, default 1800, shown in minutes.
  assert.match(settings, /label: "Refresh interval"/)
  assert.match(settings, /popup\.systemSetting\("refreshIntervalSec", 1800\)/)
  assert.match(settings, /minimum: 300/)
  assert.match(settings, /maximum: 7200/)
  assert.match(settings, /step: 300/)
  assert.match(settings, /\+ " min"/)
  assert.match(settings, /popup\.setSystem\(\{ refreshIntervalSec: value \}\)/)
  // Automatic checks and Always show, both default true, string-"true"
  // coerced like the Workspaces tab's Cycle layout toggle.
  assert.match(settings, /label: "Automatic checks"/)
  assert.match(settings, /popup\.systemSetting\("autoRefresh", true\) === true \|\| popup\.systemSetting\("autoRefresh", true\) === "true"/)
  assert.match(settings, /popup\.setSystem\(\{ autoRefresh: !checked \}\)/)
  assert.match(settings, /Check on the interval and once after startup/)
  assert.match(settings, /Checks run only when the panel is opened/)
  assert.match(settings, /label: "Always show"/)
  assert.match(settings, /popup\.systemSetting\("alwaysShow", true\) === true \|\| popup\.systemSetting\("alwaysShow", true\) === "true"/)
  assert.match(settings, /popup\.setSystem\(\{ alwaysShow: !checked \}\)/)
  assert.match(settings, /Keep the icon visible even when no updates are available/)
  assert.match(settings, /Hide the icon when everything is up to date/)
  // Four source toggles, all default true, all gated on the widget being
  // on the bar.
  for (const [key, label] of [
    ["checkAur", "AUR"],
    ["checkFlatpak", "Flatpak"],
    ["checkMise", "mise"],
    ["checkPlugins", "Plugins & themes"],
  ]) {
    assert.match(settings, new RegExp("label: \"" + label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\""))
    assert.match(settings, new RegExp("popup\\.systemSetting\\(\"" + key + "\", true\\) === true \\|\\| popup\\.systemSetting\\(\"" + key + "\", true\\) === \"true\""))
    assert.match(settings, new RegExp("popup\\.setSystem\\(\\{ " + key + ": !checked \\}\\)"))
  }
  assert.match(settings, /AUR updates from your helper \(yay or paru\)/)
  assert.match(settings, /Flatpak updates/)
  assert.match(settings, /mise dev tools/)
  assert.match(settings, /Git-managed shell plugins and themes/)
  // Not on the bar: the same shape of message as the Workspaces tab.
  assert.match(settings, /text: "Add the Arch Updates widget to the bar to change these\."/)
  assert.match(settings, /visible: !popup\.bar\.nyxiriSystemAvailable/)
  // Bar accessors mirror the workspaces/weather trio, and IPC can open
  // the tab. The validation list now covers every tab, including
  // workspaces (the old list left it out, so IPC could not open it),
  // with "appearance" kept as the Bar alias.
  assert.match(bar, /function nyxiriSystemEntryKey\(\)/)
  assert.match(bar, /Nyxiri\.baseWidgetId\(key\) === "pizza\.dirty\.arch-updates"/)
  assert.match(bar, /function nyxiriSystemSetting\(name, fallback\)/)
  assert.match(bar, /nyxiriSystemAvailable: nyxiriSystemEntryKey\(\) !== ""/)
  assert.match(bar, /function writeSystemSettings\(patch\)/)
  assert.match(bar, /shell\.updateEntryInline\("pizza\.dirty\.arch-updates", next\)/)
  assert.match(bar, /\["bar", "menu", "weather", "monitors", "workspaces", "system", "calendar", "plugins"\]/)
  assert.match(bar, /if \(wanted === "appearance"\) wanted = "bar"/)
})

test("the settings window splits Appearance into Bar, Menu, and Weather", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  const bar = read("Bar.qml")
  // No Appearance tab anywhere: the default tab and the IPC default are Bar.
  assert.doesNotMatch(settings, /property string (initialTab|tab): "appearance"/)
  assert.match(settings, /property string initialTab: "bar"/)
  assert.match(settings, /property string tab: "bar"/)
  assert.match(bar, /property string nyxiriSettingsTab: "bar"/)
  assert.match(bar, /String\(tab \|\| "bar"\)/)
  // Three columns, one per group, in the old Appearance column's place.
  assert.match(settings, /visible: popup\.tab === "bar"\n\s+width: parent\.width\n\s+spacing: Style\.space\(16\)/)
  assert.match(settings, /visible: popup\.tab === "menu"\n\s+width: parent\.width\n\s+spacing: Style\.space\(16\)/)
  assert.match(settings, /visible: popup\.tab === "weather"\n\s+width: parent\.width\n\s+spacing: Style\.space\(16\)/)
  assert.doesNotMatch(settings, /visible: popup\.tab === "appearance"/)
  // Bar holds the pill/colour/shape controls, Menu the trigger, Weather
  // the secondary location. Nothing else moved.
  assert.match(settings, /text: "BAR"/)
  assert.match(settings, /text: "SECTION PILLS"/)
  assert.match(settings, /text: "MENU TRIGGER"/)
  assert.match(settings, /text: "Secondary location"/)
  assert.match(settings, /popup\.weatherSetting\("secondaryLocation", ""\)/)
  // Menu and Weather tabs are gated like Workspaces: only when their
  // plugin is installed and enabled, once the probe has settled.
  assert.match(settings, /readonly property bool showMenuTab: !probeSettled \|\| hasPlugin\("pizza\.dirty\.nyxiri-menu"\)/)
  assert.match(settings, /readonly property bool showWeatherTab: !probeSettled \|\| hasPlugin\("pizza\.dirty\.weather"\)/)
  // A hidden Menu or Weather tab falls back to Bar.
  assert.match(settings, /if \(tab === "menu" && probeSettled && !hasPlugin\("pizza\.dirty\.nyxiri-menu"\)\) tab = "bar"/)
  assert.match(settings, /if \(tab === "weather" && probeSettled && !hasPlugin\("pizza\.dirty\.weather"\)\) tab = "bar"/)
  // Sidebar order is A-Z by label: bar, calendar-if-shown,
  // menu-if-shown, monitor bars.
  assert.ok(
    settings.indexOf('{ value: "bar", label: "Bar" }')
      < settings.indexOf('if (showCalendarTab) tabs.push({ value: "calendar", label: "Calendar" })')
      && settings.indexOf('if (showCalendarTab) tabs.push({ value: "calendar", label: "Calendar" })')
      < settings.indexOf('if (showMenuTab) tabs.push({ value: "menu", label: "Menu" })')
      && settings.indexOf('if (showMenuTab) tabs.push({ value: "menu", label: "Menu" })')
      < settings.indexOf('tabs.push({ value: "monitors", label: "Monitor Bars" })'),
    "bar, calendar, menu, monitor bars order in sidebarTabs"
  )
})

test("the sidebar tabs render in A-Z order by label", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  // A-Z by label, gating intact: a plugin's tab only when installed,
  // and the visible subset stays in A-Z order because the model is
  // built in A-Z order. The full order: Bar, Calendar, Menu,
  // Monitor Bars, Plugins, System Updater, Weather, Workspaces.
  const entries = [
    '{ value: "bar", label: "Bar" }',
    'if (showCalendarTab) tabs.push({ value: "calendar", label: "Calendar" })',
    'if (showMenuTab) tabs.push({ value: "menu", label: "Menu" })',
    'tabs.push({ value: "monitors", label: "Monitor Bars" })',
    'tabs.push({ value: "plugins", label: "Plugins" })',
    'if (showSystemTab) tabs.push({ value: "system", label: "System Updater" })',
    'if (showWeatherTab) tabs.push({ value: "weather", label: "Weather" })',
    'if (showWorkspacesTab) tabs.push({ value: "workspaces", label: "Workspaces" })',
  ]
  let prev = -1
  for (const entry of entries) {
    const at = settings.indexOf(entry)
    assert.ok(at > prev, entry + " comes after the previous sidebar tab in A-Z order")
    prev = at
  }
  // The gating is unchanged: each conditional tab still only pushes
  // when its plugin is installed and the probe has settled.
  assert.match(settings, /readonly property bool showCalendarTab: !probeSettled \|\| hasPlugin\("pizza\.dirty\.clock"\)/)
  assert.match(settings, /readonly property bool showSystemTab: !probeSettled \|\| hasPlugin\("pizza\.dirty\.arch-updates"\)/)
})

test("the settings window has a Calendar tab for the clock's calendars", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  const script = read("scripts/write-calendars.py")
  // Gating mirrors the other plugin tabs: only when the clock plugin is
  // installed and enabled, once the probe has settled.
  assert.match(settings, /readonly property bool showCalendarTab: !probeSettled \|\| hasPlugin\("pizza\.dirty\.clock"\)/)
  assert.match(settings, /if \(showCalendarTab\) tabs\.push\(\{ value: "calendar", label: "Calendar" \}\)/)
  assert.match(settings, /if \(tab === "calendar" && probeSettled && !hasPlugin\("pizza\.dirty\.clock"\)\) tab = "bar"/)
  // The tab itself, placed after System. It reads the clock's config
  // file (the pizza.dirty.clock path, not the legacy fred.clock one)
  // through a watched FileView, so edits elsewhere show up and the
  // clock refetches on the same change.
  assert.match(settings, /visible: popup\.tab === "calendar"\n\s+width: parent\.width\n\s+spacing: Style\.space\(16\)/)
  assert.match(settings, /text: "CALENDAR"/)
  assert.match(settings, /\.config\/pizza\.dirty\.clock\/calendars\.json/)
  assert.doesNotMatch(settings, /\.config\/fred\.clock\/calendars\.json/)
  assert.match(settings, /id: calendarsFile/)
  assert.match(settings, /onFileChanged: popup\.loadCalendars\(\)/)
  assert.match(settings, /function loadCalendars\(\)/)
  // List, add, remove, enable. The add field takes a remote iCal/.ics
  // link or a local .ics path: a link goes in `url`, a path in `path`,
  // which is exactly how the fetcher tells them apart.
  assert.match(settings, /model: popup\.calendars/)
  assert.match(settings, /function addCalendar\(\)/)
  assert.match(settings, /function removeCalendar\(index\)/)
  assert.match(settings, /function setCalendarEnabled\(index, enabled\)/)
  assert.match(settings, /link\.indexOf\("https:\/\/"\) === 0 \|\| link\.indexOf\("webcal:\/\/"\) === 0\) entry\.url = link/)
  assert.match(settings, /else entry\.path = link/)
  assert.match(settings, /Use https:\/\/ — the clock refuses plain http links\./)
  assert.match(settings, /text: "Add calendar"/)
  // Links are secrets: masked by default, revealed per row by an eye
  // toggle, password-field style. The add field has the same toggle.
  // A local path is not a secret and shows as-is.
  assert.match(settings, /text: calRow\.showSecret \? String\(calRow\.modelData\.url \|\| ""\) : "••••••••••••"/)
  assert.match(settings, /echoMode: popup\.newCalShowLink \? TextInput\.Normal : TextInput\.Password/)
  assert.match(settings, /text: calRow\.showSecret \? "\\udb80\\ude09" : "\\udb80\\ude08"/)
  assert.match(settings, /text: popup\.newCalShowLink \? "\\udb80\\ude09" : "\\udb80\\ude08"/)
  assert.match(settings, /onClicked: calRow\.showSecret = !calRow\.showSecret/)
  assert.match(settings, /onClicked: popup\.newCalShowLink = !popup\.newCalShowLink/)
  // Writes go through the helper script as one argv (never a shell
  // string), atomically at 0600; the tab restores the list if the
  // write fails instead of showing a calendar that is not on disk.
  assert.match(settings, /calendarsWrite\.command = \["python3", popup\.calendarsScript, "--file", popup\.calendarsPath, JSON\.stringify\(list\)\]/)
  assert.match(settings, /popup\.calendars = popup\.calendarsBeforeSave/)
  assert.match(settings, /scripts\/write-calendars\.py/)
  // Colour picker: a calendar's colour is picked in the tab, not by
  // editing calendars.json. The dot opens a swatch strip for that
  // row, the add form has the same swatches plus a custom hex field,
  // and both save through setCalendarColor / the new entry colour.
  // The clock already reads the colour for its dots, so no clock
  // change is needed: a missing colour still falls back to blue.
  assert.match(settings, /readonly property var calendarColors:/)
  assert.match(settings, /property string newCalColor: "#4285f4"/)
  assert.match(settings, /function setCalendarColor\(index, color\)/)
  assert.match(settings, /color: popup\.newCalColor, enabled: true/)
  assert.match(settings, /onClicked: calRow\.showColors = !calRow\.showColors/)
  assert.match(settings, /onClicked: popup\.setCalendarColor\(calRow\.index, modelData\)/)
  assert.match(settings, /onClicked: popup\.newCalColor = modelData/)
  assert.match(settings, /color: String\(calRow\.modelData\.color \|\| "#4285f4"\)/)
  assert.match(script, /HEX_COLOR = re\.compile\(r"\^#\[0-9a-fA-F\]\{6\}\$"\)/)
  assert.match(script, /DEFAULT_COLOR = "#4285f4"/)
  // The helper validates shape and the link scheme, never echoes a
  // value in an error, and writes atomically at 0600.
  assert.match(script, /def normalize_entry/)
  assert.match(script, /link\.startswith\("http:\/\/"\)/)
  assert.match(script, /if not link\.startswith\("https:\/\/"\) and not link\.startswith\("webcal:\/\/"\):/)
  assert.match(script, /os\.replace\(tmp_path, /)
  assert.match(script, /0o600/)
  assert.match(script, /0o700/)
  assert.doesNotMatch(script, /print\(.*url/)
})

test("the settings window has a sidebar, a bat header, and a masked body", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  // Sidebar sections, one per tab. Appearance is split: Bar, Menu,
  // Weather replace it, and Calendar joins the plugin tabs.
  assert.match(settings, /id: sidebar/)
  assert.match(settings, /\{ value: "bar", label: "Bar" \}/)
  assert.doesNotMatch(settings, /\{ value: "appearance", label: "Appearance" \}/)
  assert.match(settings, /\{ value: "menu", label: "Menu" \}/)
  assert.match(settings, /\{ value: "weather", label: "Weather" \}/)
  assert.match(settings, /\{ value: "calendar", label: "Calendar" \}/)
  assert.match(settings, /\{ value: "workspaces", label: "Workspaces" \}/)
  assert.match(settings, /\{ value: "plugins", label: "Plugins" \}/)
  // Bat header (nf-md-bat, U+F0B5F) and a close that does not shadow Window.close.
  assert.match(settings, /text: "\\udb82\\udf5f"/)
  assert.match(settings, /function closeSettings\(\)/)
  assert.doesNotMatch(settings, /onActivated: popup\.close\(\)/)
  // Input goes only to the window body.
  assert.match(settings, /mask: Region \{ item: windowBody \}/)
  // The old card file is gone.
  assert.throws(() => read("NyxiriSettings.qml"), /ENOENT/)
})

test("the bar opens settings from the bat, not from right-click or a card", () => {
  const bar = read("Bar.qml")
  assert.match(bar, /NyxiriSettingsWindow \{/)
  assert.match(bar, /component NyxiriBatButton: Item/)
  assert.match(bar, /text: "\\udb82\\udf5f"/)
  assert.match(bar, /onClicked: root\.openNyxiriSettings\(screenName\)/)
  assert.doesNotMatch(bar, /NyxiriSettings \{/)
  assert.doesNotMatch(bar, /nyxiri-right-click/)
  assert.doesNotMatch(bar, /nyxiri-settings-card/)
  assert.doesNotMatch(bar, /acceptedButtons: Qt\.RightButton/)
})

test("the Monitor Bars tab has a bat scope setting that writes through writeNyxiri", () => {
  const settings = read("NyxiriSettingsWindow.qml")
  assert.match(settings, /SectionLabel \{ text: "SETTINGS BUTTON" \}/)
  // It lives in the Monitor Bars tab now, at the bottom after the
  // per-monitor bar/widget sections, not in the Bar tab: the bat is a
  // per-monitor setting, so it belongs with the per-monitor bar rules.
  assert.ok(
    settings.indexOf('visible: popup.tab === "monitors"')
      < settings.indexOf('SectionLabel { text: "SETTINGS BUTTON" }')
      && settings.indexOf('SectionLabel { text: "SETTINGS BUTTON" }')
      < settings.indexOf('// --------------------------------------------------------- plugins'),
    "SETTINGS BUTTON sits inside the monitors tab column"
  )
  // Buttons, not a Dropdown: the Dropdown would not expand on click here.
  // One button per live screen plus "All monitors"; the names come from
  // the connected screens, never hard-coded, so there is no "main" option
  // and no monitor name in the shipped option list.
  assert.match(settings, /readonly property var batScopeOptions:/)
  assert.match(settings, /var out = \[\{ value: "all", label: "All monitors" \}\]/)
  assert.match(settings, /model: popup\.batScopeOptions/)
  assert.match(settings, /selected: popup\.bar\.nyxiri\.batScope === modelData\.value/)
  assert.match(settings, /onClicked: popup\.setBatScope\(modelData\.value\)/)
  assert.doesNotMatch(settings, /\{ value: "main", label: "Main monitor only" \}/)
  assert.match(settings, /function setBatScope\(scope\) \{\n\s+bar\.writeNyxiri\(\{ batScope: scope \}\)\n\s+\}/)
  // The bat can be hidden entirely, not just scoped to one monitor.
  // Omitted batEnabled means shown, so the toggle defaults on.
  assert.match(settings, /function setBatEnabled\(enabled\) \{\n\s+bar\.writeNyxiri\(\{ batEnabled: enabled \}\)\n\s+\}/)
  assert.match(settings, /label: "Show settings button"/)
  assert.match(settings, /description: "Hide the bat from every bar\. Settings stay reachable from a terminal: hexciri-shell pizza\.dirty\.nyxiri openSettings"/)
  assert.match(settings, /checked: popup\.bar\.nyxiri\.batEnabled !== false/)
  assert.match(settings, /onClicked: popup\.setBatEnabled\(!checked\)/)
  // The scope row greys out while the bat is hidden.
  assert.match(settings, /enabled: popup\.bar\.nyxiri\.batEnabled !== false/)
})

test("the bat button fits inside the bar thickness and its pill follows the right section", () => {
  const bar = read("Bar.qml")
  // The bar is 26 tall horizontal (28 vertical); the old hardcoded 28
  // drew a circle outlining outside the bar. The button's short side is
  // the bar's full thickness on its surface: centered, so it fills the
  // bar exactly and never exceeds it, and BorderSurface draws its border
  // inside the rect. The glyph is the full button size on its short side.
  assert.match(bar, /property int thickness: root\.barSize/)
  assert.match(bar, /thickness: barWindow\.thickness/)
  assert.match(bar, /readonly property int batSize: Math\.max\(Style\.space\(16\), thickness\)/)
  assert.match(bar, /font\.pixelSize: batSize/)
  assert.doesNotMatch(bar, /batSize \* 0\.85/)
  assert.doesNotMatch(bar, /implicitWidth: Style\.space\(28\)/)
  assert.doesNotMatch(bar, /implicitHeight: Style\.space\(28\)/)
  // Foreground, not accent: the accent made the bat harder to see.
  // Pinned to the bat glyph itself, not just any foreground in the file.
  assert.match(bar, /text: "\\udb82\\udf5f"\n\s+color: root\.barForeground/)
  // The bat is inset from the bar's edge, not flush against it.
  assert.match(bar, /anchors\.rightMargin: Style\.space\(16\)/)
  assert.match(bar, /anchors\.bottomMargin: Style\.space\(16\)/)
  // The bat sits last in the right section, so its own pill follows the
  // right section's mode, not the left's: with left mini and right island
  // the old check drew the pill twice (own pill + island pill).
  assert.match(bar, /nyxiriSectionMode\("right"\) !== "island"/)
  assert.doesNotMatch(bar, /nyxiriSectionMode\("left"\) !== "island"/)
  // The bat's ink is wider than its advance (0.938em on a 0.6em advance),
  // so the wing overhangs the Text box and the button is longer than the
  // bar is thick to hold the wingspan; the Text is shifted to centre the
  // ink (left by the overhang, down by the visual-mass offset), and on a
  // vertical bar the glyph rotates 90 degrees so the wingspan runs along
  // the bar's length, with the offsets rotated with it.
  assert.match(bar, /readonly property int batLength: Math\.round\(batSize \* 1\.35\)/)
  // A hidden bat collapses to zero size so the right modules and the
  // island pill close up over it; the shown size is unchanged.
  assert.match(bar, /implicitWidth: !batShown \? 0 : \(root\.vertical \? batSize : batLength\)/)
  assert.match(bar, /implicitHeight: !batShown \? 0 : \(root\.vertical \? batLength : batSize\)/)
  // The bat scope setting (Bar tab): "all" shows it everywhere, a monitor
  // name shows it only on that monitor. The names come from the live
  // screens, never hard-coded; there is no "main" option any more, the
  // first screen turned out to be the wrong monitor (HDMI, not DP-1).
  assert.match(bar, /function nyxiriScreenNames\(\)/)
  assert.doesNotMatch(bar, /nyxiriMainScreenName/)
  assert.doesNotMatch(bar, /screens\[0\]\.name/)
  assert.match(bar, /function nyxiriBatVisible\(screenName\)/)
  assert.match(bar, /Nyxiri\.batVisibleOn\(nyxiri, screenName, nyxiriScreenNames\(\)\)/)
  // batEnabled false is an early return in batVisibleOn, before any scope
  // check, so disabling the bat hides it on every monitor.
  const nyxiri = read("Nyxiri.js")
  assert.match(nyxiri, /function batVisibleOn\(config, screenName, knownScreens\) \{\n\s+if \(config && config\.batEnabled === false\) return false/)
  assert.match(nyxiri, /batEnabled: true/)
  assert.match(nyxiri, /if \(typeof raw\.batEnabled === "boolean"\) out\.batEnabled = raw\.batEnabled/)
  assert.match(bar, /Nyxiri\.normalize\(barConfig \? barConfig\.nyxiri : null, nyxiriScreenNames\(\)\)/)
  assert.match(bar, /readonly property bool batShown: root\.nyxiriBatVisible\(screenName\)/)
  assert.match(bar, /readonly property real inkShiftX: batSize \* 0\.17/)
  assert.match(bar, /readonly property real inkShiftY: batSize \* 0\.05/)
  assert.match(bar, /anchors\.horizontalCenterOffset: root\.vertical \? -inkShiftY : -inkShiftX/)
  assert.match(bar, /anchors\.verticalCenterOffset: root\.vertical \? -inkShiftX : inkShiftY/)
  assert.match(bar, /rotation: root\.vertical \? 90 : 0/)
})

test("a hidden bat leaves no pill behind on its monitor", () => {
  const bar = read("Bar.qml")
  // Regression, HDMI 2026-11-24: bat scope DP-4 (or batEnabled false)
  // hid the glyph, but the right island pill still drew a 16px empty
  // pill at the bar's far right edge. Its width was unconditional,
  // (batButton.x + batButton.width) - rightModules.x, and a hidden bat
  // still anchors at the right edge with width 0 while an empty
  // RightModules (width 0, anchored to batButton.left) sits 4px left
  // of it: 4 + padding*2 of empty pill, no widgets inside.
  // The island pill must not render at all when the section is empty
  // and the bat is hidden, and must end at the widgets, not at the
  // bat's old position, when the bat is hidden but widgets exist.
  assert.match(bar, /visible: root\.nyxiriSectionMode\("right"\) === "island"\n\s+&& \(rightModules\.visible \|\| batButton\.batShown\)/)
  assert.match(bar, /width: batButton\.batShown\n\s+\? \(batButton\.x \+ batButton\.width\) - rightModules\.x \+ root\.nyxiri\.pill\.padding \* 2\n\s+: rightModules\.width \+ root\.nyxiri\.pill\.padding \* 2/)
  assert.match(bar, /height: batButton\.batShown\n\s+\? \(batButton\.y \+ batButton\.height\) - rightModules\.y \+ root\.nyxiri\.pill\.padding \* 2\n\s+: rightModules\.height \+ root\.nyxiri\.pill\.padding \* 2/)
  // The bat's own mini-mode pill, glyph and click area are gated on
  // batShown too, not just on the section mode / parent visibility.
  assert.match(bar, /visible: batShown && root\.nyxiriSectionMode\("right"\) !== "island"/)
  // Shown-bat geometry is unchanged.
  assert.match(bar, /visible: batShown\n\n\s+implicitWidth: !batShown \? 0 : \(root\.vertical \? batSize : batLength\)/)
})

test("Hexciri paths and binaries: no hardcoded Omarchy plugin/state dirs or omarchy-* helpers", () => {
  const bar = read("Bar.qml")
  const settings = read("NyxiriSettingsWindow.qml")
  const installAll = read("scripts/install-all.sh")
  const install = read("scripts/install.sh")
  // A1: plugin dir is ~/.config/hexciri/plugins, never ~/.config/omarchy/plugins.
  assert.match(settings, /\.config\/hexciri\/plugins\/pizza\.dirty\.nyxiri\/scripts\/write-calendars\.py/)
  assert.match(settings, /\.config\/hexciri\/plugins\/pizza\.dirty\.nyxiri-workspaces\/bin\/mode/)
  assert.match(installAll, /PLUGINS_DIR=\$\{HOME\}\/\.config\/hexciri\/plugins/)
  assert.match(installAll, /\$HOME\/\.config\/hexciri\/shell\.json/)
  assert.match(install, /target=\$\{NYXIRI_PLUGIN_DIR:-\$HOME\/\.config\/hexciri\/plugins\/pizza\.dirty\.nyxiri\}/)
  assert.match(install, /menu_target=\$\{NYXIRI_MENU_PLUGIN_DIR:-\$HOME\/\.config\/hexciri\/plugins\/pizza\.dirty\.nyxiri-menu\}/)
  assert.match(install, /plugins_root=\$\{HOME%\/\}\/\.config\/hexciri\/plugins/)
  assert.match(bar, /hexciriConfigDir: home \+ "\/\.config\/hexciri"/)
  assert.doesNotMatch(bar, /\.config\/omarchy/)
  assert.doesNotMatch(settings, /\.config\/omarchy\/plugins/)
  assert.doesNotMatch(installAll, /\.config\/omarchy/)
  assert.doesNotMatch(install, /\.config\/omarchy/)
  // A2: bar-hidden state lives under ~/.local/state/hexciri/toggles.
  // (state/omarchy/current/theme stays: per-file symlinks exist for current/ only.)
  assert.match(bar, /\.local\/state\/hexciri\/toggles\/bar-off/)
  assert.match(bar, /path: root\.home \+ "\/\.local\/state\/hexciri\/toggles"/)
  assert.doesNotMatch(bar, /\.local\/state\/omarchy\/toggles/)
  // A3: hexciri-* helper binaries (the fork renames omarchy-* -> hexciri-*).
  assert.match(bar, /hexciri-bar sync-glass/)
  assert.match(bar, /hexciri-bar background cycle/)
  assert.match(bar, /"hexciri-bar-text-color"/)
  assert.match(installAll, /hexciri-shell shell rescanPlugins/)
  assert.match(install, /hexciri-shell shell rescanPlugins/)
  assert.doesNotMatch(bar, /Util\.execDetached\("omarchy-bar/)
  assert.doesNotMatch(bar, /"omarchy-bar-text-color"/)
  assert.doesNotMatch(installAll, /omarchy-shell/)
  assert.doesNotMatch(install, /omarchy-shell/)
  // A4: the bar-hidden IPC nudge targets the Hexciri stock bar id.
  assert.match(bar, /target: "hexciri\.bar"/)
  assert.doesNotMatch(bar, /target: "omarchy\.bar"/)
  // A5: stock workspaces is disabled by its Hexciri id. The compat alias
  // tables are only consulted by code calling resolve_plugin, and nothing
  // shows the hexciri plugin CLI resolving legacy ids, so the legacy id
  // must not be passed here.
  assert.match(installAll, /hexciri plugin disable hexciri\.workspaces/)
  assert.doesNotMatch(installAll, /omarchy\.workspaces/)
})

test("mini pill shows for every region of a section in mini mode, including the center's hanging regions", () => {
  const bar = read("Bar.qml")
  // The center's three regions share one section style: centerBegin and
  // centerEnd fold into "center" (pillSection), and the island pill
  // already spans all three. The mini gate must use that folded section,
  // not the raw region: the installer puts both the clock and the weather
  // in centerEnd, so gating on region left them with no mini pill at all
  // while island mode still showed the union pill around them.
  assert.match(bar, /\["left", "right", "center"\]\.indexOf\(pillSection\) !== -1/)
  assert.doesNotMatch(bar, /\["left", "right", "center"\]\.indexOf\(region\) !== -1/)
  // The gate still requires the section's mode to be mini, and the tray's
  // nested list still never gets a pill (its pillSection is "tray", which
  // is not in the list).
  assert.match(bar, /miniPillShown: \["left", "right", "center"\]\.indexOf\(pillSection\) !== -1\n\s+&& root\.nyxiriSectionMode\(pillSection\) === "mini"/)
  assert.match(bar, /visible: slot\.miniPillShown && slot\.widgetWidth > 0 && slot\.widgetHeight > 0/)
})
