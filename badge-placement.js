// Keep the Claude badge in an empty part of the top bar. Coordinates are
// viewport-relative CSS pixels, the same coordinate space as the overlay.
function findClaudeHeaderGap(viewWidth, viewHeight, width, height, header, occupied) {
  const margin = 8;
  const clearance = 6;
  const left = Math.max(Math.ceil(viewWidth / 2), Math.ceil((header?.left ?? 0) + margin));
  const right = Math.min(viewWidth - margin, Math.floor((header?.right ?? viewWidth) - margin));
  const top = Math.max(4, Math.ceil((header?.top ?? 0) + 4));
  const bottom = Math.min(viewHeight - 4, Math.floor((header?.bottom ?? 44) - 4));
  if (bottom - top < height || right - left < width) return null;
  const y = Math.floor((top + bottom - height) / 2);
  for (let x = right - width; x >= left; x -= 2) {
    const free = occupied.every(box =>
      box.right + clearance <= x || box.left - clearance >= x + width ||
      box.bottom + clearance <= y || box.top - clearance >= y + height
    );
    if (free) return {x,y};
  }
  return null;
}

function shouldOpenTooltipRight(providerId, pathname) {
  return providerId === 'chatgpt' && /^\/(?:new\/?)?$/.test(pathname);
}

function badgeTooltipWidth(viewWidth, anchorX) {
  const margin = 8;
  const available = viewWidth - anchorX - margin;
  // Preserve alignment where text still has room to wrap legibly.
  return Math.min(340,available >= 140 ? available : Math.max(1,viewWidth-2*margin));
}

function findBadgePopover(viewWidth, viewHeight, anchor, width, height, alignLeft = false) {
  const margin = 8;
  const gap = 6;
  const clamp = (value, low, high) => Math.max(low, Math.min(value,high));
  const preferredX = alignLeft ? anchor.x : anchor.x + anchor.width - width;
  const x = clamp(preferredX, margin, viewWidth - width - margin);
  const below = anchor.y + anchor.height + gap;
  const above = anchor.y - height - gap;
  const y = below + height <= viewHeight - margin ? below : above >= margin ? above : below;
  return {x,y:clamp(y,margin,viewHeight-height-margin)};
}
