# Senior Engineer — ui-hardening-and-refresh
T3: AnimatedMenuBar renders 4 group buttons with popover menus (role=menu), active group highlighted; labels hidden <1280 (icons + tooltip title).
T4: bars keep z-bottombar; InventorySync pill/alert lifted with `bottom-[calc(var(--bar-h,0px)+12px)]` set by pages with a bar.
T5: inspect Biggest-sources chart component for zero-size container / missing data mapping; fix rendering only.
Tricky: AnimatedMenuBar may be used in tests; keep exported name and `onNavigate` contract.
