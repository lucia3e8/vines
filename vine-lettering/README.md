# Underleaf

A mobile garden of pixel-art ivy, peas and flowering bells, live on [Selene](https://selene.tail6ca26d.ts.net:10000/underleaf/). Each plant grows from a root, sends out lateral shoots and unfolds leaves at its nodes. The spacing solver reserves room for each mature leaf and flower.

A full cycle takes 30 minutes. A new visit opens with young plants growing. The controls support pause, scrubbing and replay, and progress is saved on the device. Reduced-motion visitors start with the mature garden.

Run `python3 -m http.server 8744 --bind 127.0.0.1` in this directory to preview. Public runtime assets are served from `/var/www/underleaf` by the existing Selene Tailscale Funnel at `/underleaf/`.
