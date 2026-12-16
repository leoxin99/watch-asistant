  // Called once by our parent document. No cross-window message listener.
  window.useWatchSummary = (records, date, demoMode, leave, status) => {
    delete window.useWatchSummary
    data = validate(records)
    mode = demoMode ? 'demo' : 'local'
    prep()
    if (date >= firstDay && date <= data.archive.as_of) day = date
    const describe = () => status(mode === 'demo' ? '合成示例' : '本机查看 · 临时数据')
    document.addEventListener('click', e => {
      const link = e.target.closest('a')
      if (link) {
        const hash = link.getAttribute('href')
        if (hash.startsWith('#')) {
          e.preventDefault()
          if (hash === '#leave') leave()
          else if (tabs.includes(hash.slice(1))) goto(tabs.indexOf(hash.slice(1)))
        }
      }
      describe()
    })
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !modal.open) {
        e.preventDefault()
        leave()
      }
    })
    describe()
    render()
    return () => mode === 'local' && dirty
  }
