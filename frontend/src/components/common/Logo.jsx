import { CREST, INSTITUTE } from '../../utils/branding';

/** The official IGMIS crest. Its lettering is black, so it sits on white. */
const Logo = ({ className = 'h-12' }) => (
  <span className={`inline-flex shrink-0 bg-white rounded-lg p-1 ${className}`}>
    <img
      src={CREST.url}
      alt={`${INSTITUTE.shortName} logo`}
      width={CREST.width}
      height={CREST.height}
      className="h-full w-auto"
    />
  </span>
);

export default Logo;
