// dsh-bidi client half.
//
// DSH serves a package's `./client` export as a classic script and expects it
// to register a closure factory with the in-page module loader. This file is
// that registration, not an ES module: it must stay a single classic script
// whose only top-level effect is `window.__ModuleLoader__.load`.
//
// The factory only mutates `dir`/`unicode-bidi` on blocks inside chat message
// content. It never sets direction on the document, settings, dialogs, menus,
// or any other UI chrome.
window.__ModuleLoader__.load({
  id: '@aturzone/dsh-bidi',
  factory: () => {
    const module = { exports: {} }
    const exports = module.exports

    // Chat render units that carry user or assistant message content. The
    // rc.5 runtime names the assistant unit `assistant-step`; a future core
    // may name it `assistant`, so both are matched.
    const CONTENT_ROOT =
      '[data-chat-flow-kind="user"], [data-chat-flow-kind="assistant-step"], [data-chat-flow-kind="assistant"]'
    // Prose blocks take their own direction from their first strong character.
    const PROSE = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, th, td'
    // Code is always left-to-right and isolated from the surrounding prose.
    const CODE = 'pre, code'
    // User messages render their text inside this bubble; the bubble itself
    // has no paragraph wrapper, so it is the unit that selects a direction.
    const USER_BUBBLE = '[data-message-bubble]'
    // Marks an element this plugin changed, so dispose can restore it and a
    // second enable does not stack observers.
    const OWNED = 'data-dsh-bidi-owned'

    /** Whether the user turned the plugin off through a documented switch. */
    function disabled() {
      try {
        if (new URLSearchParams(location.search).get('dsh-bidi') === 'off') return true
        return localStorage.getItem('dsh-bidi') === 'off'
      } catch {
        // A privacy-restricted storage or opaque origin must not disable the fix.
        return false
      }
    }

    /**
     * Start observing chat content and applying direction.
     * @returns Disposer that stops observation and restores every element.
     */
    function start() {
      /** Elements this plugin changed, mapped to their original inline values. */
      const changed = new Map()
      /** Added nodes collected until the next microtask. */
      let pending = new Set()
      let scheduled = false
      let observer

      const remember = element => {
        changed.set(element, {
          dir: element.getAttribute('dir'),
          unicodeBidi: element.style.getPropertyValue('unicode-bidi'),
          unicodeBidiPriority: element.style.getPropertyPriority('unicode-bidi'),
        })
      }

      const auto = element => {
        // Respect an authored or future-core `dir`; it is not ours to replace.
        if (element.hasAttribute('dir')) return
        remember(element)
        element.setAttribute('dir', 'auto')
        element.setAttribute(OWNED, '')
      }

      const ltr = element => {
        if (element.hasAttribute('dir')) return
        remember(element)
        element.setAttribute('dir', 'ltr')
        element.style.setProperty('unicode-bidi', 'isolate')
        element.setAttribute(OWNED, '')
      }

      const restore = element => {
        const saved = changed.get(element)
        if (saved === undefined) return
        changed.delete(element)
        if (saved.dir === null) element.removeAttribute('dir')
        else element.setAttribute('dir', saved.dir)
        if (saved.unicodeBidi === '') element.style.removeProperty('unicode-bidi')
        else element.style.setProperty('unicode-bidi', saved.unicodeBidi, saved.unicodeBidiPriority)
        element.removeAttribute(OWNED)
      }

      const applyTo = element => {
        if (element.matches(PROSE)) auto(element)
        if (element.matches(CODE)) ltr(element)
      }

      const processRoot = root => {
        if (root.getAttribute('data-chat-flow-kind') === 'user') {
          const bubble = root.querySelector(USER_BUBBLE)
          if (bubble !== null) auto(bubble)
        }
        for (const element of root.querySelectorAll(PROSE)) auto(element)
        for (const element of root.querySelectorAll(CODE)) ltr(element)
      }

      /** Apply direction inside one newly added node, when it belongs to a chat unit. */
      const processNode = node => {
        if (node === null || node.nodeType !== 1 || !node.isConnected) return
        const element = node
        if (element.matches(CONTENT_ROOT)) {
          processRoot(element)
          return
        }
        const root = element.closest(CONTENT_ROOT)
        if (root !== null) {
          if (root.getAttribute('data-chat-flow-kind') === 'user') {
            const bubble = root.querySelector(USER_BUBBLE)
            if (bubble !== null) auto(bubble)
          }
          applyTo(element)
          for (const descendant of element.querySelectorAll(PROSE)) auto(descendant)
          for (const descendant of element.querySelectorAll(CODE)) ltr(descendant)
        }
        for (const nested of element.querySelectorAll(CONTENT_ROOT)) processRoot(nested)
      }

      const flush = () => {
        scheduled = false
        const nodes = pending
        pending = new Set()
        for (const node of nodes) processNode(node)
      }

      const schedule = node => {
        pending.add(node)
        if (scheduled) return
        scheduled = true
        queueMicrotask(flush)
      }

      const observeTarget = document.body ?? document.documentElement
      observer = new MutationObserver(records => {
        for (const record of records) {
          for (const node of record.addedNodes) schedule(node)
        }
      })
      observer.observe(observeTarget, { childList: true, subtree: true })

      for (const root of document.querySelectorAll(CONTENT_ROOT)) processRoot(root)

      return () => {
        observer.disconnect()
        pending.clear()
        for (const element of [...changed.keys()]) restore(element)
      }
    }

    let dispose

    /** Public runtime switch; also the target of the localStorage/query opts. */
    const api = {
      get enabled() {
        return dispose !== undefined
      },
      enable() {
        if (dispose !== undefined) return
        dispose = start()
        window.__DSH_BIDI__ = api
      },
      disable() {
        if (dispose === undefined) return
        dispose()
        dispose = undefined
      },
    }

    function apply(ctx) {
      if (disabled()) return
      ctx.effect(() => {
        dispose = start()
        window.__DSH_BIDI__ = api
        return () => {
          if (dispose !== undefined) {
            dispose()
            dispose = undefined
          }
          if (window.__DSH_BIDI__ === api) delete window.__DSH_BIDI__
        }
      }, 'bidi: chat message direction observer')
    }

    exports.name = 'bidi'
    exports.inject = []
    exports.apply = apply
    return module.exports
  },
})
