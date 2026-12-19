# House Doorbell Card

An invisible Home Assistant dashboard card that shows a pop-up with a fresh camera picture when a doorbell rings. Made for wall displays.

![Pop-up: the front door is ringing (drawn visitor)](docs/preview.png)

- Opens on every screen that shows the dashboard, or only for the users you name.
- Shows a picture only if it belongs to this ring, never an old one.
- A tap closes it, otherwise it closes after 60 seconds. Each ring opens it once.
- Takes no space on the dashboard; it is visible only in the editor.

## Installation

HACS → three-dot menu → *Custom repositories* → add `https://github.com/yannick80/ha-house-doorbell-card` with type *Dashboard*, then download **House Doorbell Card** and reload the browser.

Without HACS: copy `dist/house-doorbell-card.js` to `config/www/` and add `/local/house-doorbell-card.js?v=0.1.0` as a dashboard resource (type *JavaScript module*).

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

A picture belongs to the ring if the camera's attribute `last_image_timestamp` is at most 10 seconds older. Cameras without it: the card loads whatever picture is there after 7 seconds.

Needs Home Assistant 2026.8 or newer. `docs/demo.html` shows the card without Home Assistant.
