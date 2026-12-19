# House Doorbell Card

An invisible Home Assistant dashboard card that shows a pop-up with a fresh camera picture when a doorbell rings. Made for wall displays.

![Pop-up: the front door is ringing (drawn visitor)](docs/preview.png)

- Opens on every screen that shows the dashboard, or only for the users you name.
- Shows a picture only if it belongs to this ring, never an old one, and only one picture per ring.
- A tap closes it, otherwise it closes after 60 seconds. Each ring opens it once.
- Takes no space on the dashboard; it is visible only in the editor.

<!-- ha-marketplace:exclude-start -->
## Installation

### Home Assistant 2026.11 and newer (Marketplace)

[![Open Marketplace repository on My Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=yannick80&repository=ha-house-doorbell-card&category=plugin)

Or go to **Settings** > **Marketplace** > **Add from link**, enter `https://github.com/yannick80/ha-house-doorbell-card` (type **Dashboard**), install, and reload the browser.

### Home Assistant 2026.10 and older (HACS)

[![Open in HACS on My Home Assistant](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=yannick80&repository=ha-house-doorbell-card&category=plugin)

In HACS, add `https://github.com/yannick80/ha-house-doorbell-card` as a custom repository of type **Dashboard**, download it, and reload the browser.

### Manual installation

1. Download `house-doorbell-card.js` from the [latest release](https://github.com/yannick80/ha-house-doorbell-card/releases/latest) to `config/www/`.
2. Under **Settings** > **Dashboards** > three dots > **Resources**, add `/local/house-doorbell-card.js?v=0.1.1` as **JavaScript module**.
3. Reload the browser. Raise the `?v=` number after each update.
<!-- ha-marketplace:exclude-end -->

## Configuration

```yaml
type: custom:house-doorbell-card
users: [hallway-display]      # Home Assistant user names; leave out for everyone
duration: 60                  # seconds, optional
doorbells:
  - event: event.front_door_doorbell   # event entity that fires on a ring
    camera: camera.front_door          # optional
    name: Front door                   # optional
```

The card only shows pictures. A battery camera usually has to be told to take one, and a wall display may be dark. Do both in the automation of your doorbell:

```yaml
- action: button.press
  target:
    entity_id:
      - button.hallway_display_screen_on
      - button.front_door_snapshot
  continue_on_error: true
```

If the camera sends both a motion picture and a snapshot (attribute `last_image_source`), the card shows the snapshot. The motion picture is used only if there is no snapshot within 10 seconds.

A picture belongs to the ring if the camera's attribute `last_image_timestamp` is at most 10 seconds older. Cameras without it: the card loads whatever picture is there after 7 seconds.

Needs Home Assistant 2026.8 or newer. `docs/demo.html` shows the card without Home Assistant.
