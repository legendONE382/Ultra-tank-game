import type { RadioMessage } from './types';

export type RadioLine = Omit<RadioMessage, 'id' | 'expiresAt'>;

export interface CrewMember {
  callsign: string;
  name: string;
  role: string;
  tone: RadioMessage['tone'];
  bio: string;
}

export const CREW_ROSTER: CrewMember[] = [
  {
    callsign: 'SABLE-1',
    name: 'Sgt. Vera Kowalski',
    role: 'Tank Commander',
    tone: 'commander',
    bio: 'Twelve years inside heavy armor. After the Iron Legion shattered 2nd Battalion across Highway 9, she kept "Iron Sable" rolling north.',
  },
  {
    callsign: 'HALE',
    name: 'Cpl. Marcus Hale',
    role: 'Master Gunner',
    tone: 'gunner',
    bio: 'Quiet ballistic technician obsessed with flank angles and ammo-rack tolerances. Rarely wastes a depleted-uranium sabot.',
  },
  {
    callsign: 'NOVAK',
    name: 'Pfc. Tomas Novak',
    role: 'Driver / Mechanic',
    tone: 'driver',
    bio: 'Youngest member inside the hull. Pulls miracle turns from the AGT-1500 turbine when rounds start howling down narrow avenues.',
  },
  {
    callsign: 'KRAKEN-0',
    name: 'Col. Darien Varga',
    role: '4th Iron Legion · Hostile',
    tone: 'enemy',
    bio: 'Rogue armored theorist commanding experimental 152mm OBJ-195 dreadnoughts. Broadcasts on unencrypted frequencies to rattle opposing crews.',
  },
];

export const KOWALSKI = (text: string): RadioLine => ({
  speaker: 'Kowalski',
  role: 'CDR',
  callsign: 'SABLE-1',
  text,
  tone: 'commander',
});

export const HALE = (text: string): RadioLine => ({
  speaker: 'Hale',
  role: 'GNR',
  callsign: 'SABLE-1',
  text,
  tone: 'gunner',
});

export const NOVAK = (text: string): RadioLine => ({
  speaker: 'Novak',
  role: 'DRV',
  callsign: 'SABLE-1',
  text,
  tone: 'driver',
});

export const OVERLORD = (text: string): RadioLine => ({
  speaker: 'Overlord',
  role: 'HQ',
  callsign: 'CMD-NET',
  text,
  tone: 'command',
});

export const VARGA = (text: string): RadioLine => ({
  speaker: 'Col. Varga',
  role: 'HOSTILE',
  callsign: 'KRAKEN-0',
  text,
  tone: 'enemy',
});

export interface MissionStory {
  missionId: number;
  act: string;
  environmentLabel: string;
  shortPitch: string;
  dossierBrief: string;
  intelQuote: string;
  intelSource: string;
  intelLogTitle: string;
  intelLogBody: string;
  opening: RadioLine[];
  firstKill: RadioLine;
  reinforcement?: RadioLine;
  halfCleared: RadioLine;
  victoryLine: RadioLine;
  defeatLine: RadioLine;
}

export const MISSION_STORIES: Record<number, MissionStory> = {
  1: {
    missionId: 1,
    act: 'ACT I · THE SHATTERED ROAD',
    environmentLabel: 'Desert canyon',
    shortPitch: 'Sweep the highway and rally beneath the canyon viaduct.',
    dossierBrief:
      'Highway 9 is closed, but the first screen is only a pair of unmanned scouts. Sweep them at your own pace, cut their relay, and follow the green rally marker through the canyon.',
    intelQuote:
      '"Highway 9 belongs to whoever owns the dust. Send every survivor home in pieces."',
    intelSource: 'INTERCEPTED LEGION DISPATCH · 16:48',
    intelLogTitle: 'BLACK BOX #01 — AMBUSH AT MILE 42',
    intelLogBody:
      'Recovered radio manifest from the Al-Anbar fuel depot shows the convoy was not a raid—it was a staging screen. Serial prefixes match missing Eastern prototype hulls moved north toward Fulda Sector before dawn.',
    opening: [
      OVERLORD(
        'Sable-1, get a range on the two scouts. The canyon relay is still quiet.'
      ),
      KOWALSKI(
        'One group at a time. Once the scouts are gone, we can move the rally point forward.'
      ),
    ],
    firstKill: HALE(
      'Scratch one! That turret cleared twenty feet. Two more down the gorge.'
    ),
    halfCleared: NOVAK(
      'We’re actually chewing right through them! Fuel depot glow is dead ahead.'
    ),
    victoryLine: KOWALSKI(
      'Relay silent. The passage is open. Follow the manifest north, Sable-1.'
    ),
    defeatLine: OVERLORD(
      'Sable-1 transponder lost in Red Canyon. Signal gone flat. Standby recovery.'
    ),
  },
  2: {
    missionId: 2,
    act: 'ACT II · MIST & TIMBER',
    environmentLabel: 'Forest valley',
    shortPitch: 'Protect the supply rover on its way across the wind farm.',
    dossierBrief:
      'The crew needs to bring an unmanned engineering rover to the staging post. It waits for the road to clear and will only move if Sable-1 stays close. Bring it through in two legs.',
    intelQuote:
      '"I watched one desert tank wreck my pickets. Let’s see how it breathes in the pines."',
    intelSource: 'OPEN CHANNEL · CALLSIGN KRAKEN-0',
    intelLogTitle: 'BLACK BOX #02 — EYES OVER THE VALLEY',
    intelLogBody:
      'Decrypted sweep logs from the ruined SAM carrier confirm Col. Darien Varga personally ordered air denial along the river corridor so heavy rail cars could unload inside Kestrel Metro unopposed.',
    opening: [
      OVERLORD(
        'Sable-1, the supply rover is holding at the green rally point. Meet it when you are ready.'
      ),
      KOWALSKI(
        'It will wait for us to clear the road. We stay close until it reaches the depot.'
      ),
    ],
    firstKill: KOWALSKI(
      'That’s your answer, Varga. Push left flank—watch for the BMPs darting between cabins.'
    ),
    halfCleared: HALE(
      'Half the screen is dark. Switch to HE rounds when we line up that radar dish.'
    ),
    victoryLine: KOWALSKI(
      'Convoy delivered with everything intact. The recovered cargo points to Kestrel Plaza.'
    ),
    defeatLine: VARGA(
      'Another valiant crew feeding the pines. Close the valley and lock frequency.'
    ),
  },
  3: {
    missionId: 3,
    act: 'ACT III · BOULEVARD OF ASH',
    environmentLabel: 'Shattered city',
    shortPitch:
      'Disable the boulevard sentries and bring down the Kestrel command post.',
    dossierBrief:
      'Kestrel Plaza was evacuated before the Legion moved in. Their unmanned perimeter patrol covers the avenue. Cut the isolated relay, then demolish the fortified command building.',
    intelQuote:
      '"Steel dies blind inside city streets. Let the masonry bury them."',
    intelSource: 'INTERCEPTED LEGION ORDER · KESTREL HQ',
    intelLogTitle: 'BLACK BOX #03 — THE EVACUATION PROMISE',
    intelLogBody:
      'Inside the bombed civic plaza bunker, technicians left behind cold launch keys for two prototype 152mm autoloaders codenamed ALPHA and TITAN. Varga abandoned the city to buy six hours of train transit to the refinery.',
    opening: [
      OVERLORD(
        'The plaza is evacuated. I see two unmanned sentries on the avenue.'
      ),
      KOWALSKI(
        'We deal with the patrol first. Command has marked the relay as our next phase.'
      ),
    ],
    firstKill: HALE(
      'Hostile lit up inside the boulevard! Concrete dust everywhere—flip thermal if it blinds you.'
    ),
    reinforcement: VARGA(
      'Hold that plaza! Quick-reaction armor, box Sable-1 inside the northern avenue!'
    ),
    halfCleared: KOWALSKI(
      'Their downtown net is cracking. Clear the avenue and secure the northern command relay.'
    ),
    victoryLine: KOWALSKI(
      'Kestrel command is down. Take the drive from the relay. There is a transmission window at the rail yard.'
    ),
    defeatLine: KOWALSKI(
      'Breech hit—engine fire—get out through the driver hatch! Bail out!'
    ),
  },
  4: {
    missionId: 4,
    act: 'ACT IV · CONCRETE TEETH',
    environmentLabel: 'Industrial steppe',
    shortPitch: 'Hold the rail relay for two short transmission windows.',
    dossierBrief:
      'The rail yard relay can decode Kestrel’s recovered logs. Keep Sable-1 inside the marked circle while each upload runs. A small patrol will arrive for each transmission.',
    intelQuote:
      '"Every crater only proves their command fears what crosses the border tonight."',
    intelSource: 'CAPTURED OFFICER JOURNAL · YARD 7',
    intelLogTitle: 'BLACK BOX #04 — FORGE OF THE LEGION',
    intelLogBody:
      'Shipping crates stamped with 152mm uranium penetrators confirm Varga re-tooled three dormant mills. At least one experimental OBJ-195 already moved under its own power into the Carpathian mountain pass.',
    opening: [
      OVERLORD(
        'The relay is up by the loading rails. Drive into the marked ring to start.'
      ),
      KOWALSKI(
        'If we leave the ring, the upload pauses. Let the scouts come to us.'
      ),
    ],
    firstKill: NOVAK(
      'Boom! Felt that shockwave through the seat bolts. Keep rolling!'
    ),
    reinforcement: VARGA(
      'Enough. QRF squad, roll out of the northern depot and crush their flanks now!'
    ),
    halfCleared: KOWALSKI(
      'Breach is wide open! Stay sharp for flankers looping around the warehouses.'
    ),
    victoryLine: KOWALSKI(
      'Receipt confirmed. The pass is compromised. We need to keep the bridge open for our side.'
    ),
    defeatLine: OVERLORD(
      'Sable-1 down inside the bunker killzone. Calling off the follow-on push.'
    ),
  },
  5: {
    missionId: 5,
    act: 'ACT V · COLD IRON',
    environmentLabel: 'Alpine pass',
    shortPitch: 'Stop two crossing waves at the frozen checkpoint.',
    dossierBrief:
      'The frozen bridge is the last open route to the refinery. Set up on the signed approach, then intercept each pair of runners. The operation fails if even one reaches the far checkpoint.',
    intelQuote:
      '"Meet the future of armored warfare, Sergeant. Pray your composite armor holds."',
    intelSource: 'WIDEBAND BROADCAST · COL. VARGA',
    intelLogTitle: 'BLACK BOX #05 — PROJECT GOLIATH',
    intelLogBody:
      'Telemetry pulled from OBJ-195 hull #01 reveals nearly impenetrable frontal wedge plating—yet its side turbine skirts remain vulnerable to flanked 120mm sabot. Two final units sit fueled inside the Scorched Citadel.',
    opening: [
      OVERLORD(
        'I can see the span ahead. Move to the approach and watch the checkpoint.'
      ),
      KOWALSKI(
        'We stop every runner before the line. You will have time to regroup between waves.'
      ),
    ],
    firstKill: HALE(
      'Snow’s steaming around a dead hull. Watch the elevation angles across these drifts.'
    ),
    reinforcement: VARGA(
      'Deploy Object-195! Show Sable-1 what one hundred fifty-two millimeters sounds like!'
    ),
    halfCleared: KOWALSKI(
      'Don’t trade blows head-on with a heavy! Pop smoke, boost wide, hammer its sides!'
    ),
    victoryLine: KOWALSKI(
      'Nobody got through. The road to the refinery is ours.'
    ),
    defeatLine: VARGA(
      'The cold claims steel faster than men. Send the wreckage south as a warning.'
    ),
  },
  6: {
    missionId: 6,
    act: 'FINALE · BLACK SUN',
    environmentLabel: 'Refinery citadel',
    shortPitch:
      'Disable the refinery screen, contain the reserve heavy, and shut down Black Sun.',
    dossierBrief:
      'Command has separated the refinery defenses into three readable contacts: the outer relay screen, a single reserve heavy, and the final control building. Regroup after each phase.',
    intelQuote:
      '"Four cities, five battles, one stubborn tank. Come take the throne of ash yourself."',
    intelSource: 'DIRECT FREQUENCY · KRAKEN-0',
    intelLogTitle: 'BLACK BOX #06 — DAWN AFTER BLACK SUN',
    intelLogBody:
      'At 19:14 local time, OBJ-195 TITAN suffered catastrophic ammunition detonation beneath cooling tower two. Surviving Legion detachments laid down arms within forty minutes. "Iron Sable" rolled out at sunrise with twelve bounce scars across its front glacis.',
    opening: [
      OVERLORD(
        'Sable-1 finally made it to the refinery. My last relay is still on the board.'
      ),
      KOWALSKI(
        'We clear the screen first, then the reserve heavy. One assignment at a time.'
      ),
    ],
    firstKill: HALE(
      'Elite Guard hull cracked wide open! They bleed just like the rest!'
    ),
    reinforcement: VARGA(
      'All reserves to the inner yard! TITAN rolling forward—I finish this crew myself!'
    ),
    halfCleared: OVERLORD(
      'All allied channels are listening, Sable-1. Bring down TITAN and end this war!'
    ),
    victoryLine: KOWALSKI(
      'Control is down. Static on Kraken’s channel. The war is over, but field command is open if you want another assignment.'
    ),
    defeatLine: OVERLORD(
      'Iron Sable fell inside the inner citadel. Their callsign stays on the board forever.'
    ),
  },
};

export const BARKS = {
  ammoRack: [
    () => HALE('AMMO RACK! Secondary detonation—that hull is vapor!'),
    () => NOVAK('WHOA! Did you see that turret launch?!'),
    () => KOWALSKI('Direct carousel punch. Textbook gunnery, Hale!'),
  ],
  flankCrit: [
    () => HALE('Clean flank punch—straight through the engine deck!'),
    () => KOWALSKI('Right in their thin skirt! Keep angling wide!'),
  ],
  perfectReload: [
    () => HALE('Breech slammed hot—overcharged round UP!'),
    () => KOWALSKI('Fast hands! Send it downrange!'),
  ],
  ricochetPlayerHit: [
    () => NOVAK('Glanced right off the nose! Chobham armor earning its keep!'),
    () => KOWALSKI('Deflected! Keep the hull angled like that!'),
  ],
  ricochetEnemy: [
    () =>
      HALE(
        'Shell skipped off their thick cheek! Shift to their side or pop HE!'
      ),
    () => KOWALSKI('Heavy frontal angle—flank wide with turbine surge!'),
  ],
  longKill: [
    () => HALE('Long-range bullseye! Laser math never lies.'),
    () => KOWALSKI('Hell of a sniper shot across the valley, Hale!'),
  ],
  closeKill: [
    () => NOVAK('Point-blank knockout! Paint’s scorched off our fender!'),
    () => HALE('Too close for comfort—target melted!'),
  ],
  streak: [
    () => KOWALSKI('Three down back-to-back! Keep that momentum rolling!'),
    () => HALE('Iron Sable is unstoppable—feed me another target!'),
    () => NOVAK('They can’t even swing their turrets fast enough!'),
  ],
  lowHull: [
    () => NOVAK('Armor critical! Hit [R] for field welds or pop [G] smoke!'),
    () => KOWALSKI('Sparks in the turret basket—angle hard and repair now!'),
  ],
  salvage: [
    () => NOVAK('Salvage crate latched! Crew pulled fresh supplies aboard.'),
    () => KOWALSKI('Good grab—keep pressing their wrecks for salvage.'),
  ],
  contractDone: [
    () =>
      OVERLORD(
        'Bonus tactical contract confirmed, Sable-1. Extra War Bonds wired.'
      ),
    () =>
      KOWALSKI(
        'Secondary objective stamped. Nice payday waiting at the armory.'
      ),
  ],
  barrage: [
    () => HALE('Fire mission received. Rounds are on the way—keep them pinned!'),
    () => NOVAK('Barrage inbound! That grid is about to disappear.'),
    () => KOWALSKI('Artillery has the coordinates. Do not walk into our own fire.'),
  ],
  reinforcements: [
    () => KOWALSKI('New contacts rolling in! Shift your hull and pick a lane.'),
    () => HALE('More armor entering the fight—watch the flanks!'),
    () => NOVAK('I see fresh tracks. They are trying to swarm us!'),
  ],
  bossPhase: [
    () => VARGA('You think that armor makes you safe? Burn with the rest.'),
    () => KOWALSKI('That monster just changed tempo—stay off its nose!'),
    () => HALE('It is enraging! Hit the flank before it reloads!'),
  ],
};

export function pickBark(key: keyof typeof BARKS): RadioLine {
  const arr = BARKS[key];
  return arr[Math.floor(Math.random() * arr.length)]();
}
