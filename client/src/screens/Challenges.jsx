import { useNav } from '../nav.js';
import ChallengeList from './admin/ChallengeList.jsx';
export default function Challenges({ isAdmin }) { return <div className="page"><ChallengeList isAdmin={isAdmin} /></div>; }
