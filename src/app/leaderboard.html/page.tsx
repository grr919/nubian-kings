import EparchCrownMark from "@/components/EparchCrownMark";
import Standings from "./standings";
import styles from "./leaderboard.module.css";

const levels = [
  { id: "beginner", title: "Beginner", location: "The Al-Azhar Mosque" },
  { id: "amateur", title: "Amateur", location: "The Cathedral at Qasr Ibrim" },
  { id: "master", title: "Master", location: "The Rock Church of Lalibela" },
];

export default function Leaderboard() {
  return (
    <main className="landing levelLanding">
      <section className="panel levelSelectPanel">
        <EparchCrownMark className="royalMark" />
        <h1>Leaderboard</h1>
        <p className="subtitle">Nubian Kings</p>
        <a href="/" className="landingBack">Game menu</a>
        <div className={styles.levels}>
          {levels.map(level => (
            <section className={`panel ${styles.level}`} key={level.id} aria-labelledby={level.id}>
              <h2 className="levelName" id={level.id}>{level.title}</h2>
              <p className={styles.location}>{level.location}</p>
              <div className={styles.boards}>
                <Standings level={level.id} opponent="people" />
                <Standings level={level.id} opponent="computer" />
              </div>
            </section>
          ))}
        </div>
      </section>
    </main>
  );
}
