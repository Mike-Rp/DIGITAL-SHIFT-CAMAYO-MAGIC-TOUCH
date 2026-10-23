const icon = '/brand/digitalshift-icon.png'
const full = '/brand/digitalshift-full.png'

export function CompactBrand({ className = '' }: { className?: string }) {
  return <div className={`brand ${className}`.trim()}>
    <span className="brand-icon-frame"><img src={icon} alt="" aria-hidden="true" width="400" height="382" /></span>
    <span className="brand-copy"><span className="brand-name">DigitalShift</span><span className="brand-subtitle">CAMAYO MAGIC TOUCH</span></span>
  </div>
}

export function FullBrand({ className = '' }: { className?: string }) {
  return <div className={`brand-full-surface ${className}`.trim()}>
    <img src={full} alt="DigitalShift — CAMAYO MAGIC TOUCH" width="1760" height="390" />
  </div>
}
