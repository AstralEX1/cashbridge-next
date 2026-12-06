// Award badge over the hero heading: laurels around two short lines, like the badges other sites show.
// Source of the result: The BCH Bullet's BLAZE results issue.
const SOURCE = 'https://thebchbullet.substack.com/p/the-bch-bullet-sunday-29th-november'

// Left laurel branch; the right one is the same drawing mirrored in CSS.
const Laurel = () => (
  <svg viewBox="-1.5 -2 17.5 49" width="18" height="50" aria-hidden>
    <path d="M15 46C3 38 1 19 9 3" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    <path
      fill="currentColor"
      d="M11.7 43.28Q6.83 45.09 2.83 41.78Q7.7 39.97 11.7 43.28ZM10.01 41.37Q7.52 37.49 9.63 33.38Q12.11 37.27 10.01 41.37ZM8.09 38.53Q3.12 39.01 0.22 34.95Q5.19 34.47 8.09 38.53ZM6.9 36.21Q5.49 32.01 8.41 28.68Q9.82 32.88 6.9 36.21ZM5.65 32.88Q0.91 32.27 -0.92 27.85Q3.82 28.47 5.65 32.88ZM4.97 30.24Q4.49 26.03 7.9 23.49Q8.37 27.71 4.97 30.24ZM4.39 26.57Q0.16 25.14 -0.72 20.76Q3.51 22.18 4.39 26.57ZM4.21 23.71Q4.5 19.75 8.07 18.01Q7.78 21.97 4.21 23.71ZM4.31 19.81Q0.66 17.82 0.56 13.66Q4.21 15.65 4.31 19.81ZM4.63 16.84Q5.52 13.25 9.06 12.22Q8.17 15.8 4.63 16.84ZM5.4 12.85Q2.45 10.55 2.97 6.84Q5.92 9.14 5.4 12.85ZM6.23 9.86Q7.53 6.8 10.83 6.39Q9.52 9.44 6.23 9.86ZM8.31 4.45Q7.84 0.66 11.01 -1.46Q11.48 2.32 8.31 4.45Z"
    />
  </svg>
)

export function AwardBadge() {
  return (
    <a className="landing-award" href={SOURCE} target="_blank" rel="noopener noreferrer" aria-label="Award-winning bridge: 1st place, Mainnet Track, BCH BLAZE hackathon">
      <Laurel />
      <span>
        <small>Award-winning bridge</small>
        <strong>1st place · BCH BLAZE</strong>
      </span>
      <Laurel />
    </a>
  )
}
