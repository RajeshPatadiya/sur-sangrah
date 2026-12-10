const fs = require('fs');
const path = require('path');

/**
 * Patches ExpoModulesJSI JavaScriptObject.swift for Xcode 26.3+ (Swift 6.2.3+)
 * where capturing `nonisolated(unsafe) let slot` across `JavaScriptActor.assumeIsolated`
 * triggers "sending 'slot' risks causing data races". Passing the address as a Sendable
 * UInt and reconstructing the pointer inside the synchronous isolated block preserves
 * identical runtime behavior while satisfying Swift 6 region isolation.
 */
function patchExpoModulesJsiSwift62() {
  const target = path.join(
    __dirname,
    '..',
    'node_modules',
    'expo-modules-jsi',
    'apple',
    'Sources',
    'ExpoModulesJSI',
    'Runtime',
    'Values',
    'JavaScriptObject.swift'
  );

  if (!fs.existsSync(target)) {
    console.log('[patch-expo-ios-swift62] JavaScriptObject.swift not present, skipping.');
    return;
  }

  let src = fs.readFileSync(target, 'utf8');
  if (src.includes('let slotAddress = UInt(bitPattern: slot)')) {
    console.log('[patch-expo-ios-swift62] Already patched cleanly.');
    return;
  }

  const originalBlock = [
    '    nonisolated(unsafe) let slot = buffer.baseAddress!',
    '    expo.emplaceUndefined(slot)',
    '    defer {',
    '      expo.destroyValues(slot, 1)',
    '    }',
    "    // The runtime can't be deallocated during a call on its JavaScript thread, so it's borrowed without",
    '    // a retain.',
    '    try runtime._withUnsafeGuaranteedRef { runtime in',
    '      try JavaScriptActor.assumeIsolated {',
    '        try encode(JavaScriptValue.Slot(slot), runtime)',
    '      }',
    '    }',
  ].join('\n');

  const patchedBlock = [
    '    let slot = buffer.baseAddress!',
    '    let slotAddress = UInt(bitPattern: slot)',
    '    expo.emplaceUndefined(slot)',
    '    defer {',
    '      expo.destroyValues(slot, 1)',
    '    }',
    "    // The runtime can't be deallocated during a call on its JavaScript thread, so it's borrowed without",
    '    // a retain.',
    '    try runtime._withUnsafeGuaranteedRef { runtime in',
    '      try JavaScriptActor.assumeIsolated {',
    '        let isolatedSlot = UnsafeMutablePointer<facebook.jsi.Value>(bitPattern: slotAddress)!',
    '        try encode(JavaScriptValue.Slot(isolatedSlot), runtime)',
    '      }',
    '    }',
  ].join('\n');

  const normalized = src.replace(/\r\n/g, '\n');
  if (!normalized.includes(originalBlock)) {
    throw new Error('[patch-expo-ios-swift62] Expected withEncodedValue block not found in JavaScriptObject.swift');
  }

  const lineEnding = src.includes('\r\n') ? '\r\n' : '\n';
  const updated = normalized.replace(originalBlock, patchedBlock).replace(/\n/g, lineEnding);
  fs.writeFileSync(target, updated, 'utf8');
  console.log('[patch-expo-ios-swift62] Patched JavaScriptObject.swift for Swift 6.2 strict concurrency.');
}

patchExpoModulesJsiSwift62();
