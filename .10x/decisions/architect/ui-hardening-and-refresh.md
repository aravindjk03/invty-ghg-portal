# Architect — ui-hardening-and-refresh
See ADR-001. Components touched: index.css tokens; tailwind.config.js z-scale; TopBar + AnimatedMenuBar (grouped menus);
PlanStatus (compact on phones); InventorySync (pill/alert positions); page bottom bars (z + padding); Dashboard charts
(display only); Scope pages right rail (sticky); hub month picker; Accordion (inert when collapsed).
Layer order: raised 10 < sticky 20 < bottom-bar 30 < header 40 < dropdown 50 < drawer 60 < modal 70 < toast 80 < tooltip 90.
Failure modes: menu clipped by header overflow (menus render absolutely under header, header overflow visible).
