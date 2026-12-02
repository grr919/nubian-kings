"use client";

import { trackComputerGame } from "@/lib/computer-wins";

import Image from "next/image";
import PlayIdentity from "./PlayIdentity";
import { playDiceSound } from "./dice-sound";
import SecondStrikePrompt from "./SecondStrikePrompt";
import SecondStrikeNotice from "./SecondStrikeNotice";
import { acknowledgeSecondStrikeExplanation } from "@/game/second-strike";
import { SECOND_STRIKE_RULE } from "@/game/second-strike";
import ReadingCardGuide from "./ReadingCardGuide";
import { openingWarText, conflictStatisticPrompt } from "@/game/player-language";
import { canResumeGame } from "@/game/resumable-game";
import { ComparisonHighlights, ComparisonStatCard, ComparisonScoreDetail } from "./ComparisonHighlights";
import { getCardArtwork } from "@/game/card-artwork";
import CardBack from "./CardBack";
import InspectionButton from "./CardInspection";

import { useEffect, useMemo, useState } from "react";
import EparchCrownMark from "@/components/EparchCrownMark";
import MasterArmyBoard, { moveArmyCard } from "@/components/MasterArmyBoard";
import EliminatedGamePrompt from "@/components/EliminatedGamePrompt";
import FeedbackButton from "@/components/FeedbackButton";
import FactionPortrait from "@/components/FactionPortrait";
import GameStateBanner from "@/components/GameStateBanner";
import cardData from "@/data/cards.json";
import {
  decideMasterSecondStrike,
  masterNpcWantsSecondStrike,
  activeMasterPlayer,
  activateMasterArmyEffect,
  activateMasterClockBackward,
  activateMasterClockForward,
  activateMasterRandomDiscard,
  activateMasterSupport,
  applyMasterNileFlood,
  masterInterruptAvailable,
  availableMasterGuarantees,
  availableMasterSupporters,
  beginMasterEffectComparison,
  autoArrangeMasterCards,
  beginMasterConstruction,
  chooseMasterNpcAttack,
  chooseMasterNpcArmyEffect,
  chooseMasterNpcEffect,
  confirmMasterArmy,
  constructionCards,
  designateMasterPriestProtection,
  eligibleMasterEliminationTargets,
  eliminateWithMasterEffect,
  finishMasterEffectComparison,
  interruptMasterComparison,
  isLegalInitialPile,
  legalMasterPileAddition,
  legalMasterAttackers,
  legalMasterTargets,
  masterArmySize,
  masterHeirChoices,
  passMasterEffectOpportunity,
  prepareMasterGame,
  replenishMasterArmy,
  resolveMasterAttack,
  resolveMasterNpcReplenishment,
  skipMasterReplenishment,
  spendMasterGuarantee,
  type MasterInterruption,
  type MasterAttack,
  type MasterCard,
  type MasterConstruction,
  type MasterEvent,
  type MasterPile,
  type MasterPlayer,
  type MasterState,
  type MasterVictoryMode,
  type MasterEffectsMode,
} from "@/game/master";
import { MASTER_SAVE_KEY, parseMasterGame, serializeMasterGame } from "@/game/master-save";
import { humanMayEndEliminatedGame } from "@/game/elimination";
import { comparisonActionText, declaredActionText, factionActor, factionForces, interruptedOutcomeText, masterActionLanguage, masterRoundOutcomeText } from "@/game/player-language";
import { FACTIONS } from "@/game/setup";
import type { Stat } from "@/game/types";

const STATS: Stat[] = ["strength", "zeal", "wealth"];
const MASTER_NPC_ATTACK_KEY = "nubian-kings:master-npc-attack:v1";
const INFO: Record<string, { name: string; mark: string }> = {
  "nubian-christians": { name: "Nubian Christians", mark: "NC" },
  "egyptian-christians": { name: "Egyptian Christians", mark: "EC" },
  "ethiopian-christians": { name: "Ethiopian Christians", mark: "XC" },
  "egyptian-muslims": { name: "Egyptian Muslims", mark: "EM" },
  "ethiopian-jews": { name: "Ethiopian Jews", mark: "EJ" },
};

interface MasterReview {
  secondStrike?: boolean;
  stat: Stat;
  attacker: MasterCard[];
  target: MasterCard[];
  attackerUnitId: string;
  targetUnitId: string;
  attackerPlayerId: string;
  targetPlayerId: string;
  scores: Array<{ playerId: string; unitId: string; base: number; die: number; total: number }>;
  tie: boolean;
  winnerId?: string;
  cancelReason?: "interrupt" | "immunity";
  interruptedBy?: MasterInterruption;
  guarantees?: string[];
}

function artwork(card: MasterCard) {
  return getCardArtwork(card);
}

function playerLabel(player: MasterPlayer) {
  return player.controller === "human" ? `You · ${INFO[player.factionId].name}` : INFO[player.factionId].name;
}

function masterComparisonAction(stat: Stat, attacker: MasterPlayer, target: MasterPlayer) {
  return comparisonActionText(stat, attacker.controller === "human" ? "You" : factionActor(INFO[attacker.factionId].name), target.controller === "human" ? "your forces" : factionForces(INFO[target.factionId].name), true, attacker.controller === "human" ? "your" : "their");
}

function possessive(player: MasterPlayer) {
  if (player.controller === "human") return "Your";
  const name = INFO[player.factionId].name;
  return `${name}${name.endsWith("s") ? "'" : "'s"}`;
}

function eventText(event: MasterEvent, state: MasterState) {
  const player = "playerId" in event ? state.players.find((candidate) => candidate.id === event.playerId) : undefined;
  const who = player?.controller === "human" ? "You" : player ? INFO[player.factionId].name : "A player";
  if (event.type === "tie") return "The comparison ended in a tie. Neither unit was lost.";
  if (event.type === "cancelled") return event.reason === "immunity" ? "Conversion cancelled: the revealed target is immune." : `${interruptedOutcomeText(event.stat ?? "strength", event.interruptedBy)} Neither unit was defeated.`;
  if (event.type === "defeated") return `${player ? possessive(player) : "A player's"} ${event.heir ? "heir" : event.cardIds.length === 1 ? "card" : "pile"} was defeated.`;
  if (event.type === "replenishment-available") return `${who} may replenish the army.`;
  if (event.type === "replenished") return event.source === "discard" ? `${who} recovered a defeated card.` : `${who} drew a hidden reserve card.`;
  if (event.type === "replenishment-skipped") return `${who} declined replenishment.`;
  if (event.type === "player-eliminated") return `${player ? possessive(player) : "A player's"} heir was eliminated.`;
  if (event.type === "turn-advanced") return player?.controller === "human" ? "You begin the next turn." : `${who} begin the next turn.`;
  if (event.type === "game-won") return `${who} won the game.`;
  return "";
}

function MasterCardView({ card, visible = card.face === "up", defeated = false, badge }: { card: MasterCard; visible?: boolean; defeated?: boolean; badge?: string }) {
  const image = artwork(card);
  return <div className={`card amateurCard masterCard ${visible ? "face" : "back"} ${defeated ? "reviewDefeated" : ""}`}>
    {badge && <span className="amateurBadge">{badge}</span>}
    {visible && image ? <><img className="cardArtwork" src={image} alt="" /></>
      : visible ? <><h3>{card.name}</h3><div className="cardStats">{STATS.map((stat) => <span key={stat}><b>{card[stat]}</b>{stat}</span>)}</div></>
      : <CardBack />}
    {defeated && <span className="outcomeMark">Defeated</span>}
  </div>;
}

function clonePiles(piles: MasterPile[]) {
  return piles.map((pile) => ({ ...pile, cards: [...pile.cards] }));
}

export default function MasterClient() {
  const [screen, setScreen] = useState<"home" | "setup" | "heir" | "arrange" | "game">("home");
  const [state, setState] = useState<MasterState>();
  const [prepared, setPrepared] = useState<ReturnType<typeof prepareMasterGame>>();
  const [construction, setConstruction] = useState<MasterConstruction>();
  const [draftPiles, setDraftPiles] = useState<MasterPile[]>([]);
  const [undo, setUndo] = useState<MasterPile[][]>([]);
  const [faction, setFaction] = useState<(typeof FACTIONS)[number]>(FACTIONS[0]);
  const [npcCount, setNpcCount] = useState<number | "random">("random");
  const [openingPlayer, setOpeningPlayer] = useState<"random" | "human" | "npc">("random");
  const [victoryMode, setVictoryMode] = useState<MasterVictoryMode>("standard");
  const [effectsMode, setEffectsMode] = useState<MasterEffectsMode>("off");
  const [seed, setSeed] = useState("");
  const [floods, setFloods] = useState(false);
  const [hasSave, setHasSave] = useState(false);
  const [help, setHelp] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [review, setReview] = useState<MasterReview>();
  const [npcAttack, setNpcAttack] = useState<MasterAttack>();
  const [selectedStat, setSelectedStat] = useState<Stat>();
  const [attackerId, setAttackerId] = useState<string>();
  const [history, setHistory] = useState<string[]>([]);
  const [watchAfterElimination, setWatchAfterElimination] = useState(false);
  const eliminationPending = humanMayEndEliminatedGame(state) && !watchAfterElimination;

  useEffect(() => setHasSave(canResumeGame(parseMasterGame(localStorage.getItem(MASTER_SAVE_KEY) ?? ""))), []);
  useEffect(() => { if (review) window.scrollTo({ top: 0, left: 0, behavior: "auto" }); }, [review]);

  function persist(next: MasterState) {
    trackComputerGame("master", next);
    if (canResumeGame(next)) localStorage.setItem(MASTER_SAVE_KEY, serializeMasterGame(next));
    else localStorage.removeItem(MASTER_SAVE_KEY);
    setHasSave(canResumeGame(next));
  }

  function assemble() {
    const next = prepareMasterGame({ humanFaction: faction, npcCount: npcCount === "random" ? undefined : npcCount, nileFloods: floods, victoryMode, effectsMode, openingPlayer, seed: seed || undefined });
    setSeed(next.random.seed);
    setPrepared(next);
    setScreen("heir");
  }

  function chooseHeir(id: string) {
    if (!prepared) return;
    const next = beginMasterConstruction(prepared, id);
    setConstruction(next);
    setDraftPiles([]);
    setUndo([]);
    setPrepared(undefined);
    setScreen("arrange");
  }

  const allSetupCards = useMemo(() => construction ? constructionCards(construction) : [], [construction]);
  const assignedIds = useMemo(() => new Set(draftPiles.flatMap((pile) => pile.cards.map((card) => card.id))), [draftPiles]);
  const unassigned = allSetupCards.filter((card) => !assignedIds.has(card.id));

  function moveCard(cardId: string, targetPileId?: string) {
    const card = allSetupCards.find((item) => item.id === cardId);
    if (!card) return;
    const next = moveArmyCard(allSetupCards, draftPiles, card, targetPileId);
    if (!next) return;
    setUndo((prior) => [...prior, clonePiles(draftPiles)]);
    setDraftPiles(next);
  }

  function resetArrangement() {
    if (draftPiles.length) setUndo((prior) => [...prior, clonePiles(draftPiles)]);
    setDraftPiles([]);
  }

  function autoArrange() {
    setUndo((prior) => [...prior, clonePiles(draftPiles)]);
    setDraftPiles(autoArrangeMasterCards(allSetupCards, "human-pile"));
  }

  function undoArrangement() {
    const prior = undo.at(-1);
    if (!prior) return;
    setDraftPiles(clonePiles(prior));
    setUndo((items) => items.slice(0, -1));
  }

  function confirmArmy() {
    if (!construction || unassigned.some(card => card.type === "thing") || !draftPiles.every((pile) => isLegalInitialPile(pile.cards))) return;
    const next = confirmMasterArmy(construction, clonePiles(draftPiles));
    next.awaitingStart = true;
    localStorage.removeItem(MASTER_NPC_ATTACK_KEY);
    persist(next);
    setState(next);
    setWatchAfterElimination(false);
    setConstruction(undefined);
    setHistory(["The twenty-card armies are locked into piles visible to their owners. The heirs stand ready behind them."]);
    setScreen("game");
  }

  function continueGame() {
    const saved = parseMasterGame(localStorage.getItem(MASTER_SAVE_KEY) ?? "");
    if (!saved || !canResumeGame(saved)) return;
    try {
      const pending = JSON.parse(localStorage.getItem(MASTER_NPC_ATTACK_KEY) ?? "null");
      if (pending && typeof pending.attackerUnitId === "string" && typeof pending.targetPlayerId === "string" && typeof pending.targetUnitId === "string" && STATS.includes(pending.stat)) setNpcAttack(pending);
    } catch { localStorage.removeItem(MASTER_NPC_ATTACK_KEY); }
    setState(saved);
    setWatchAfterElimination(false);
    setHistory(["Master game restored."]);
    setScreen("game");
  }

  function addEvents(events: MasterEvent[], next: MasterState) {
    const lines = events.map((event) => eventText(event, next)).filter(Boolean);
    setHistory((prior) => [...lines.reverse(), ...prior].slice(0, 24));
  }

  function locateUnit(game: MasterState, playerId: string, unitId: string) {
    const player = game.players.find((candidate) => candidate.id === playerId)!;
    return player.heir.id === unitId ? [player.heir] : player.army.find((pile) => pile.id === unitId)!.cards;
  }

  function attack(targetPlayerId: string, targetUnitId: string, forced?: { attackerUnitId: string; stat: Stat }) {
    if (!state) return;
    const currentAttackerId = forced?.attackerUnitId ?? attackerId;
    const stat = forced?.stat ?? selectedStat;
    if (!currentAttackerId || !stat) return;
    localStorage.removeItem(MASTER_NPC_ATTACK_KEY);
    setNpcAttack(undefined);
    const attackerPlayerId = activeMasterPlayer(state).id;
    const beforeAttacker = structuredClone(locateUnit(state, attackerPlayerId, currentAttackerId)).map((card) => ({ ...card, face: "up" as const }));
    const beforeTarget = structuredClone(locateUnit(state, targetPlayerId, targetUnitId)).map((card) => ({ ...card, face: "up" as const }));
    const next = structuredClone(state);
    if (next.effectsMode === "on") {
      const pending = beginMasterEffectComparison(next, { attackerUnitId: currentAttackerId, targetPlayerId, targetUnitId, stat });
      if (pending.cancelled) {
        const before = structuredClone(pending);
        const events = finishMasterEffectComparison(next);
        const scores = events.filter((event): event is Extract<MasterEvent, { type: "score" }> => event.type === "score").map(({ playerId, unitId, base, die, total }) => ({ playerId, unitId, base, die, total }));
        setReview({ secondStrike: Boolean(state.secondStrike?.accepted), stat, attacker: before.attackerCards, target: before.defenderCards, attackerUnitId: currentAttackerId, targetUnitId, attackerPlayerId, targetPlayerId, scores, tie: true, cancelReason: before.cancelReason });
        addEvents(events, next);
      }
      setSelectedStat(undefined);
      setAttackerId(undefined);
      persist(next);
      setState(next);
      return;
    }
    const events = resolveMasterAttack(next, { attackerUnitId: currentAttackerId, targetPlayerId, targetUnitId, stat });
    const scores = events.filter((event): event is Extract<MasterEvent, { type: "score" }> => event.type === "score").map(({ playerId, unitId, base, die, total }) => ({ playerId, unitId, base, die, total }));
    if (scores.some(score => score.die > 0)) playDiceSound();
    setReview({ secondStrike: Boolean(state.secondStrike?.accepted), stat, attacker: beforeAttacker, target: beforeTarget, attackerUnitId: currentAttackerId, targetUnitId, attackerPlayerId, targetPlayerId, scores, tie: events.some((event) => event.type === "tie") });
    setSelectedStat(undefined);
    setAttackerId(undefined);
    persist(next);
    setState(next);
    addEvents(events, next);
  }

  function decideEffect(kind: "pass" | "flood" | "guarantee" | "interrupt" | "eliminate" | "clock-forward" | "clock-backward" | "support" | "priest" | "recruit", cardId?: string, targetPlayerId?: string, targetCardId?: string, supporterId?: string, side?: "attacker" | "defender", destinationPileId?: string) {
    if (!state?.pendingEffectComparison) return;
    const next = structuredClone(state);
    const pendingComparison = next.pendingEffectComparison!;
    const before = structuredClone(pendingComparison);
    const playerId = next.players[pendingComparison.priorityIndex].id;
    let events: MasterEvent[] | undefined;
    if (kind === "flood") {
      applyMasterNileFlood(next, playerId);
      if (pendingComparison.dice.some(die => die > 0)) playDiceSound();
    }
    else if (kind === "guarantee") spendMasterGuarantee(next, playerId, cardId!);
    else if (kind === "interrupt") events = interruptMasterComparison(next, playerId, cardId!);
    else if (kind === "eliminate") eliminateWithMasterEffect(next, playerId, cardId!, targetPlayerId!, targetCardId!);
    else if (kind === "clock-forward") activateMasterClockForward(next, playerId, cardId!);
    else if (kind === "clock-backward") activateMasterClockBackward(next, playerId, cardId!);
    else if (kind === "support") activateMasterSupport(next, playerId, cardId!, supporterId!, side!);
    else if (kind === "priest") designateMasterPriestProtection(next, playerId, cardId!, targetCardId!);
    else if (kind === "recruit") activateMasterArmyEffect(next, playerId, cardId!, destinationPileId);
    else if (passMasterEffectOpportunity(next, playerId)) events = finishMasterEffectComparison(next);
    if (events) {
      const scores = events.filter((event): event is Extract<MasterEvent, { type: "score" }> => event.type === "score").map(({ playerId: id, unitId, base, die, total }) => ({ playerId: id, unitId, base, die, total }));
      const loser = events.find((event): event is Extract<MasterEvent, { type: "defeated" }> => event.type === "defeated")?.playerId;
      setReview({ secondStrike: Boolean(state.secondStrike?.accepted), stat: before.attack.stat, attacker: before.attackerCards, target: before.defenderCards, attackerUnitId: before.attack.attackerUnitId, targetUnitId: before.attack.targetUnitId, attackerPlayerId: before.attackerPlayerId, targetPlayerId: before.defenderPlayerId, scores, tie: events.some((event) => event.type === "tie" || event.type === "cancelled"), winnerId: before.forcedWinnerId ?? (loser ? loser === before.attackerPlayerId ? before.defenderPlayerId : before.attackerPlayerId : undefined), cancelReason: events.find((event): event is Extract<MasterEvent, { type: "cancelled" }> => event.type === "cancelled")?.reason ?? before.cancelReason, guarantees: before.guarantees, interruptedBy: events.find((event): event is Extract<MasterEvent, { type: "cancelled" }> => event.type === "cancelled")?.interruptedBy });
      addEvents(events, next);
    }
    persist(next);
    setState(next);
  }

  function useArmyEffect(sourceId: string, targetPlayerId?: string, destinationPileId?: string, targetCardId?: string, clock?: "forward" | "backward") {
    if (!state) return;
    const next = structuredClone(state);
    if (clock === "forward") activateMasterClockForward(next, activeMasterPlayer(next).id, sourceId);
    else if (clock === "backward") activateMasterClockBackward(next, activeMasterPlayer(next).id, sourceId);
    else if (targetCardId && Number([activeMasterPlayer(next).heir, ...activeMasterPlayer(next).army.flatMap((pile) => pile.cards)].find((card) => card.id === sourceId)?.artFile?.match(/^\d+/)?.[0] ?? 0) === 176) designateMasterPriestProtection(next, activeMasterPlayer(next).id, sourceId, targetCardId);
    else if (targetCardId) eliminateWithMasterEffect(next, activeMasterPlayer(next).id, sourceId, targetPlayerId!, targetCardId);
    else if (targetPlayerId) activateMasterRandomDiscard(next, activeMasterPlayer(next).id, sourceId, targetPlayerId);
    else activateMasterArmyEffect(next, activeMasterPlayer(next).id, sourceId, destinationPileId);
    persist(next);
    setState(next);
  }

  function continueSecondStrikeExplanation() {
    if (!state?.secondStrike) return;
    const next = structuredClone(state);
    acknowledgeSecondStrikeExplanation(next.secondStrike!, "solo");
    persist(next);
    setState(next);
  }

  function decideSecondStrike(accept: boolean) {
    if (!state?.secondStrike) return;
    const next = structuredClone(state);
    const events = decideMasterSecondStrike(next, next.secondStrike!.playerId, accept);
    setSelectedStat(undefined);
    setAttackerId(undefined);
    persist(next);
    setState(next);
    addEvents(events, next);
  }

  useEffect(() => {
    if (!state || review || eliminationPending || state.phase !== "second-strike" || !state.secondStrike) return;
    const chooser = state.players.find(player => player.id === state.secondStrike!.playerId);
    if (chooser?.controller !== "npc" || !state.secondStrike.explanationAcks?.includes("solo")) return;
    const timer = window.setTimeout(() => decideSecondStrike(masterNpcWantsSecondStrike(state)), 700);
    return () => window.clearTimeout(timer);
  }, [state, review, eliminationPending]);

  function applyReplenishment(kind: "draw" | "skip", cardId?: string) {
    if (!state) return;
    const next = structuredClone(state);
    const events = kind === "draw" ? replenishMasterArmy(next, cardId) : skipMasterReplenishment(next);
    persist(next);
    setState(next);
    addEvents(events, next);
  }

  useEffect(() => {
    if (!state || state.awaitingStart || review || npcAttack || eliminationPending || state.phase !== "attack" || activeMasterPlayer(state).controller !== "npc") return;
    setThinking(true);
    const timer = window.setTimeout(() => {
      const actionState = structuredClone(state);
      const effect = chooseMasterNpcArmyEffect(actionState);
      if (effect) {
        const playerId = activeMasterPlayer(actionState).id;
        if (effect.kind === "army") activateMasterArmyEffect(actionState, playerId, effect.cardId);
        else if (effect.kind === "clock-forward") activateMasterClockForward(actionState, playerId, effect.cardId);
        else if (effect.kind === "random-discard") activateMasterRandomDiscard(actionState, playerId, effect.cardId, effect.targetPlayerId);
        else if (effect.kind === "eliminate") eliminateWithMasterEffect(actionState, playerId, effect.cardId, effect.targetPlayerId, effect.targetCardId);
        else designateMasterPriestProtection(actionState, playerId, effect.cardId, effect.targetCardId);
        persist(actionState);
        setState(actionState);
        setThinking(false);
        return;
      }
      const action = chooseMasterNpcAttack(actionState);
      persist(actionState);
      setState(actionState);
      localStorage.setItem(MASTER_NPC_ATTACK_KEY, JSON.stringify(action));
      setNpcAttack(action);
      setThinking(false);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [state, review, npcAttack, eliminationPending]);

  useEffect(() => {
    if (!state || review || eliminationPending || state.phase !== "replenish") return;
    const pending = state.players.find((player) => player.id === state.pendingReplenishmentPlayerId);
    if (pending?.controller !== "npc") return;
    setThinking(true);
    const timer = window.setTimeout(() => {
      const next = structuredClone(state);
      const events = resolveMasterNpcReplenishment(next);
      persist(next);
      setState(next);
      addEvents(events, next);
      setThinking(false);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [state, review, eliminationPending]);

  useEffect(() => {
    if (state?.phase !== "effects" || !state.pendingEffectComparison || review || state.players[state.pendingEffectComparison.priorityIndex].controller !== "npc") return;
    const timer = window.setTimeout(() => {
      const choice = chooseMasterNpcEffect(state);
      if (choice.kind === "flood") decideEffect("flood");
      else if (choice.kind === "guarantee" || choice.kind === "interrupt") decideEffect(choice.kind, choice.cardId);
      else if (choice.kind === "eliminate") decideEffect("eliminate", choice.cardId, choice.targetPlayerId, choice.targetCardId);
      else if (choice.kind === "support") decideEffect("support", choice.cardId, undefined, undefined, choice.supporterId, choice.side);
      else decideEffect("pass");
    }, 500);
    return () => window.clearTimeout(timer);
  }, [state, review]);

  function endEliminatedGame() {
    localStorage.removeItem(MASTER_SAVE_KEY);
    localStorage.removeItem(MASTER_NPC_ATTACK_KEY);
    setHasSave(false);
    setState(undefined);
    setReview(undefined);
    setNpcAttack(undefined);
    setSelectedStat(undefined);
    setAttackerId(undefined);
    setThinking(false);
    setWatchAfterElimination(false);
    setHistory([]);
    setScreen("home");
  }

  const heirOptions = useMemo(() => prepared ? masterHeirChoices(prepared) : [], [prepared]);

  if (screen === "home") return <main className="landing masterLanding"><section className="panel titlePanel">
    <p className="kicker">MASTER LEVEL: THE ROCK CHURCH OF LALIBELA</p><EparchCrownMark className="royalMark" /><h1>Nubian Kings</h1><p className="subtitle">Armies assembled in hidden formations</p>
    <p>Build twenty cards into legal piles, protect your heir, and defeat opposing formations as complete units.</p>
    <PlayIdentity destination="/master" playOptions="level-play-options" />
    <div className="actions" id="level-play-options"><button onClick={() => setScreen("setup")}>Play against the computer</button>{hasSave && <button className="secondary" onClick={continueGame}>Resume browser game</button>}<a className="buttonLink secondary" href="/master/multiplayer">Play against other players</a></div>
    <div className="routeLinks landingLinks"><button className="textButton" onClick={() => setHelp(true)}>Master Rules</button><a className="landingBack" href="/">Return to Main</a></div>
    <small>Build your army and challenge the other kingdoms.</small>
    <footer className="landingFooter">© 2026 Nile South Games<a href="https://nilesouth.app/"><Image src="/highland-logo.png" width={60} height={40} alt="Nile South Games home" unoptimized /></a></footer>
  </section>{help && <MasterHelp effectsMode={effectsMode} onClose={() => setHelp(false)} />}</main>;

  if (screen === "setup") return <main className="setupPage"><section className="setupPanel">
    <button className="backButton" onClick={() => setScreen("home")}>← Back</button><p className="kicker">MASTER GAME</p><h1>Assemble your army:</h1><p className="lede">Choose your civilization and heir, then arrange twenty privately revealed cards into legal piles.</p>
    <h2>Choose a civilization:</h2><div className="factionGrid">{FACTIONS.map((id) => <button key={id} className={`faction faction-${id} ${faction === id ? "selected" : ""}`} onClick={() => setFaction(id)}><FactionPortrait factionId={id} /><span>{INFO[id].name}</span>{faction === id && <b>Selected</b>}</button>)}</div>
    <div className="settings">
      <label><span>Computer opponents</span><select value={npcCount} onChange={(event) => setNpcCount(event.target.value === "random" ? "random" : Number(event.target.value))}><option value="random">Random (1–4)</option>{[1,2,3,4].map((count) => <option key={count} value={count}>{count}</option>)}</select></label>
      <label><span>Opening initiative</span><select value={openingPlayer} onChange={(event) => setOpeningPlayer(event.target.value as "random" | "human" | "npc")}><option value="random">Random participant</option><option value="human">You</option><option value="npc">Computer opponent</option></select></label>
      <label><span>Victory rule</span><select value={victoryMode} onChange={(event) => setVictoryMode(event.target.value as MasterVictoryMode)}><option value="standard">First heir eliminated</option><option value="long">Last heir standing</option></select></label>
      <label><span>Special effects</span><select value={effectsMode} onChange={(event) => setEffectsMode(event.target.value as MasterEffectsMode)}><option value="off">Effects Off · Core rules</option><option value="on">Effects On · printed card powers</option></select></label>
      <label className="toggle"><input type="checkbox" checked={floods} onChange={(event) => setFloods(event.target.checked)} /><span><b>Nile Floods</b><small>Add one d6 to each competing unit.</small></span></label>
      <label className="seedSetting"><span><b>Game seed</b><small>Use identical settings and a seed to reproduce setup.</small></span><input value={seed} maxLength={48} placeholder="Generated automatically" onChange={(event) => setSeed(event.target.value)} /></label>
    </div><button className="beginButton" onClick={assemble}>Choose Heir</button>
  </section></main>;

  if (screen === "heir" && prepared) return <main className="setupPage"><section className="setupPanel heirSetup">
    <button className="backButton" onClick={() => { setPrepared(undefined); setScreen("setup"); }}>← Back</button><p className="kicker">CHOOSE YOUR HEIR</p><h1>Select a Leader:</h1>
    <p className="lede">After you choose, the other Leaders return to the faction deck before your twenty cards are dealt.</p>
    <div className="heirChoices">{heirOptions.map((card) => <div key={card.id}><button className="bareCardButton" onClick={() => chooseHeir(card.id)}><MasterCardView card={card} visible /></button><b>{card.name}</b></div>)}</div><small>Computer factions choose their own heirs.</small>
  </section></main>;

  if (screen === "arrange" && construction) {
    const complete = unassigned.every(card => card.type !== "thing") && draftPiles.every((pile) => isLegalInitialPile(pile.cards));
    return <main className="setupPage masterArrangePage"><section className="masterArrangePanel">
      <header><div><p className="kicker">BUILD YOUR ARMY</p><h1>Arrange twenty cards:</h1><p>People and Places may stand alone. Two or more People need a Place to share a pile. Give every object to a Person. You may combine cards into piles with one Place and any number of People and objects.</p></div><div className="arrangeActions"><button className="secondary" disabled={!undo.length} onClick={undoArrangement}>Undo</button><button className="secondary" onClick={resetArrangement}>Reset</button><button onClick={autoArrange}>Auto-arrange</button></div></header>
      <MasterArmyBoard cards={allSetupCards} piles={draftPiles} onMove={moveCard} renderCard={(card) => <MasterCardView card={card} visible badge={card.type === "leader" ? "person" : card.type} />} />
      <footer className="arrangeFooter"><span>{complete ? "Your army is ready. People and Places may stand alone." : `${unassigned.filter(card => card.type === "thing").length} objects need a Person.`}</span><button disabled={!complete} onClick={confirmArmy}>Confirm Army</button></footer>
    </section></main>;
  }

  if (!state) return null;
  const active = activeMasterPlayer(state);
  const human = state.players.find((player) => player.controller === "human")!;
  const humanTurn = !state.awaitingStart && active.controller === "human" && state.phase === "attack";
  const pending = state.players.find((player) => player.id === state.pendingReplenishmentPlayerId);
  const winner = state.players.find((player) => player.id === state.winnerId);
  const feedbackDiagnostics = { level: "Master" as const, seed: state.random.seed, round: state.round, phase: state.phase, humanFaction: INFO[human.factionId].name, npcCount: state.players.filter((player) => player.controller === "npc").length, nileFloods: state.nileFloods, victoryMode: state.victoryMode, recentHistory: history.slice(0, 10) };
  const allowedAttackers = new Set(humanTurn && selectedStat ? legalMasterAttackers(state) : []);
  const effectCards = [human.heir, ...human.army.flatMap(pile => pile.cards)];
  const hasEffectOption = Boolean(state.pendingEffectComparison && (
    availableMasterGuarantees(state, human.id).length
    || effectCards.some(source => eligibleMasterEliminationTargets(state, human.id, source.id).length || availableMasterSupporters(state, human.id, source.id).length)
    || effectCards.some(card => {
      if (card.face !== "up" || card.effectSpent) return false;
      const number = Number(card.artFile?.match(/^\d+/)?.[0] ?? 0);
      return masterInterruptAvailable(card, human.id, state.pendingEffectComparison!.attackerPlayerId, state.pendingEffectComparison!.attack.stat)
        || [3, 85, 129, 176].includes(number)
        || ([1, 51, 52, 89, 132].includes(number) && (state.turnBoundaries?.length ?? 0) >= 2)
        || ([10, 12, 141].includes(number) && Boolean(state.mercenaryReserve?.length));
    })
  ));

  return <main className="gamePage amateurGame masterGame">
    <GameStateBanner opening={state.round === 1 && state.phase !== "complete" ? openingWarText(state.players) : undefined} players={state.players} viewerId={human.id}
      thinking={thinking}
      title={state.awaitingStart ? "The armies are ready." : review ? `Review the ${masterActionLanguage(review.stat).noun}:` : npcAttack ? declaredActionText(npcAttack.stat) : state.phase === "complete" ? "Game complete." : thinking ? `${INFO[active.factionId].name} are deciding…` : state.phase === "replenish" ? `${pending?.controller === "human" ? "You may" : INFO[pending!.factionId].name + " may"} replenish.` : humanTurn ? !selectedStat ? "Choose a statistic:" : !attackerId ? "Choose your pile:" : state.secondStrike?.accepted ? "Choose the exposed heir:" : "Choose an enemy target:" : `${INFO[active.factionId].name}'s turn`}
      detail={state.awaitingStart ? `Inspect the armies below. ${INFO[active.factionId].name} will take the first turn when you begin play.` : npcAttack ? `Unrevealed opposing cards stay hidden until you resolve the ${masterActionLanguage(npcAttack.stat).noun}.` : humanTurn ? masterArmySize(human) ? "Choose an army pile. Your heir cannot act until every army card is gone." : "Your heir is your last card and must act alone." : "Losing piles are discarded as complete units."}
    />

    {state.awaitingStart && <section className="chooser"><p>Let the first conflict begin when you are ready.</p><button onClick={() => { const next = { ...state, awaitingStart: false }; persist(next); setState(next); }}>Begin play</button></section>}

      {!review && state.phase === "second-strike" && state.secondStrike && <SecondStrikePrompt explanationReady={state.secondStrike.explanationAcks?.includes("solo") ?? false} onContinue={continueSecondStrikeExplanation} isYou={state.secondStrike.playerId === human.id} playerName={INFO[state.players.find(p => p.id === state.secondStrike!.playerId)!.factionId].name} targetName={INFO[state.players.find(p => p.id === state.secondStrike!.targetPlayerId)!.factionId].name} victoryMode={state.victoryMode} onDecide={decideSecondStrike} />}
    {review ? <MasterReviewPanel review={review} state={state} onContinue={() => setReview(undefined)} /> : <section className="amateurBoard masterBoard">
      <MasterPlayerArea player={human} active={active.id === human.id} attackerId={attackerId} highlightIds={new Set(npcAttack?.targetPlayerId === human.id ? [npcAttack.targetUnitId] : [])} allowedAttackers={allowedAttackers} targetIds={new Set()} onUnit={setAttackerId} />
      <div className="amateurOpponents">{state.players.filter((player) => player.controller === "npc").map((player) => {
        const targets = humanTurn && attackerId && selectedStat ? new Set(legalMasterTargets(state, player.id, selectedStat)) : new Set<string>();
        const highlights = new Set<string>();
        if (npcAttack && active.id === player.id) highlights.add(npcAttack.attackerUnitId);
        if (npcAttack?.targetPlayerId === player.id) highlights.add(npcAttack.targetUnitId);
        return <MasterPlayerArea key={player.id} player={player} active={active.id === player.id} highlightIds={highlights} allowedAttackers={new Set()} targetIds={targets} onUnit={(id) => attack(player.id, id)} />;
      })}</div>
    </section>}

    {!review && state.phase === "effects" && state.pendingEffectComparison && <section className="chooser npcChoicePanel"><SecondStrikeNotice accepted={state.secondStrike?.accepted} /><p>{masterComparisonAction(state.pendingEffectComparison.attack.stat, state.players.find((player) => player.id === state.pendingEffectComparison!.attackerPlayerId)!, state.players.find((player) => player.id === state.pendingEffectComparison!.defenderPlayerId)!)}</p><p>{masterActionLanguage(state.pendingEffectComparison.attack.stat).actor}: {state.pendingEffectComparison.scores[0]}{state.pendingEffectComparison.dice[0] ? ` + Flood ${state.pendingEffectComparison.dice[0]}` : ""} · {masterActionLanguage(state.pendingEffectComparison.attack.stat).target}: {state.pendingEffectComparison.scores[1]}{state.pendingEffectComparison.dice[1] ? ` + Flood ${state.pendingEffectComparison.dice[1]}` : ""}</p>{(state.players[state.pendingEffectComparison.priorityIndex].controller !== "human" || state.pendingEffectComparison.floodPending || hasEffectOption) && <p>{state.players[state.pendingEffectComparison.priorityIndex].controller === "human" ? state.pendingEffectComparison.floodPending ? "Roll Nile Flood dice." : "Choose an effect or pass." : "Waiting for an opponent’s effect choice."}</p>}{state.players[state.pendingEffectComparison.priorityIndex].controller === "human" && (state.pendingEffectComparison.floodPending ? <button onClick={() => decideEffect("flood")}>Roll Nile Flood dice</button> : <div>{hasEffectOption && <>{availableMasterGuarantees(state, human.id).map((card) => <button key={card.id} onClick={() => decideEffect("guarantee", card.id)}>Spend {card.name} guarantee</button>)}{[human.heir, ...human.army.flatMap((pile) => pile.cards)].filter((card) => masterInterruptAvailable(card, human.id, state.pendingEffectComparison!.attackerPlayerId, state.pendingEffectComparison!.attack.stat)).map((card) => <button key={card.id} onClick={() => decideEffect("interrupt", card.id)}>Interrupt with {card.name}</button>)}{[human.heir, ...human.army.flatMap((pile) => pile.cards)].filter((card) => card.face === "up" && !card.effectSpent && [1, 3, 51, 52, 85, 89, 129, 132].includes(Number(card.artFile?.match(/^\d+/)?.[0] ?? 0))).map((card) => { const forward = [3, 85, 129].includes(Number(card.artFile?.match(/^\d+/)?.[0] ?? 0)); return <button key={card.id} disabled={!forward && (state.turnBoundaries?.length ?? 0) < 2} onClick={() => decideEffect(forward ? "clock-forward" : "clock-backward", card.id)}>{forward ? "Advance" : "Retreat"} the clock with {card.name}</button>; })}{[human.heir, ...human.army.flatMap((pile) => pile.cards)].flatMap((source) => availableMasterSupporters(state, human.id, source.id).flatMap((supporter) => (Number(source.artFile?.match(/^\d+/)?.[0] ?? 0) === 156 ? ["attacker", "defender"] as const : ["defender"] as const).map((side) => <button key={`${source.id}-${supporter.id}-${side}`} onClick={() => decideEffect("support", source.id, undefined, undefined, supporter.id, side)}>Support {side} with {supporter.name} via {source.name}</button>)))}{[human.heir, ...human.army.flatMap((pile) => pile.cards)].filter((source) => source.face === "up" && !source.effectSpent && Number(source.artFile?.match(/^\d+/)?.[0] ?? 0) === 176).flatMap((source) => [human.heir, ...human.army.flatMap((pile) => pile.cards)].map((target) => <button key={`${source.id}-${target.id}`} onClick={() => decideEffect("priest", source.id, undefined, target.id)}>Protect {target.name} with {source.name}</button>))}{[human.heir, ...human.army.flatMap((pile) => pile.cards)].flatMap((source) => eligibleMasterEliminationTargets(state, human.id, source.id).map((target) => <button key={`${source.id}-${target.card.id}`} onClick={() => decideEffect("eliminate", source.id, target.playerId, target.card.id)}>Eliminate {target.card.face === "up" ? target.card.name : "hidden card"} with {source.name}</button>))}{[human.heir, ...human.army.flatMap((pile) => pile.cards)].filter((source) => source.face === "up" && !source.effectSpent && [10, 12, 141].includes(Number(source.artFile?.match(/^\d+/)?.[0] ?? 0))).flatMap((source) => [<button key={`${source.id}-new`} disabled={!state.mercenaryReserve?.length} onClick={() => decideEffect("recruit", source.id)}>Recruit with {source.name} as new pile</button>, ...human.army.filter((pile) => pile.id === state.pendingEffectComparison!.attack.attackerUnitId || pile.id === state.pendingEffectComparison!.attack.targetUnitId).map((pile) => <button key={`${source.id}-${pile.id}`} disabled={!state.mercenaryReserve?.length || !legalMasterPileAddition(pile.cards, { ...source, id: "preview-mercenary", type: "person" })} onClick={() => decideEffect("recruit", source.id, undefined, undefined, undefined, undefined, pile.id)}>Recruit into {pile.id}</button>)])}</>}<button onClick={() => decideEffect("pass")}>{hasEffectOption ? "Pass" : "Continue"}</button></div>)}</section>}
    {!review && humanTurn && !state.secondStrike?.accepted && state.effectsMode === "on" && <section className="chooser npcChoicePanel"><h2>Available card effects</h2>{[human.heir, ...human.army.flatMap((pile) => pile.cards)].filter((card) => card.face === "up" && !card.effectSpent && card.revealedRound !== state.round).flatMap((card) => { const number = Number(card.artFile?.match(/^\d+/)?.[0] ?? 0); return [1, 3, 8, 10, 12, 51, 52, 75, 84, 85, 89, 92, 103, 110, 129, 132, 138, 141, 174, 176].includes(number) ? [<div key={card.id}><b>{card.name}</b>{number === 176 ? [human.heir, ...human.army.flatMap((pile) => pile.cards)].map((target) => <button key={target.id} onClick={() => useArmyEffect(card.id, undefined, undefined, target.id)}>Protect {target.name}</button>) : [1, 3, 51, 52, 85, 89, 129, 132].includes(number) ? <button disabled={![3, 85, 129].includes(number) && (state.turnBoundaries?.length ?? 0) < 2} onClick={() => useArmyEffect(card.id, undefined, undefined, undefined, [3, 85, 129].includes(number) ? "forward" : "backward")}>{[3, 85, 129].includes(number) ? "Advance" : "Retreat"} the clock</button> : number === 174 ? eligibleMasterEliminationTargets(state, human.id, card.id).map((target) => <button key={target.card.id} onClick={() => useArmyEffect(card.id, target.playerId, undefined, target.card.id)}>Eliminate {target.card.face === "up" ? target.card.name : "hidden card"}</button>) : [92, 103].includes(number) ? state.players.filter((player) => !player.eliminated && player.id !== human.id).map((player) => <button key={player.id} onClick={() => useArmyEffect(card.id, player.id)}>Discard a random hidden card from {INFO[player.factionId].name}</button>) : <><button onClick={() => useArmyEffect(card.id)}>{[75, 138].includes(number) ? "Increase army limit and draw" : "Deploy as a new pile"}</button>{![75, 138].includes(number) && human.army.map((pile) => <button key={pile.id} onClick={() => useArmyEffect(card.id, undefined, pile.id)}>Add to pile {human.army.indexOf(pile) + 1}</button>)}</>}</div>] : []; })}</section>}
    {!review && humanTurn && <section className="chooser amateurChooser"><SecondStrikeNotice accepted={state.secondStrike?.accepted} /><p>{!selectedStat ? conflictStatisticPrompt(state.round) : !attackerId ? masterArmySize(human) ? "Choose your pile to initiate the comparison." : "Your heir is your last card. Choose it to initiate the comparison." : selectedStat === "strength" ? "Select an enemy pile to attack. An exposed heir may also be selected." : selectedStat === "zeal" ? "Select an enemy pile whose forces you will attempt to convert. An exposed heir may also be selected." : "Select an enemy pile whose forces you will attempt to influence with your wealth. An exposed heir may also be selected."}</p><div>{STATS.map((stat) => <button key={stat} disabled={!state.players.some(player => legalMasterTargets(state, player.id, stat).length)} className={selectedStat === stat ? "chosenStat" : ""} onClick={() => { setSelectedStat(stat); setAttackerId(undefined); }}><span>{stat === "strength" ? "⚔" : stat === "zeal" ? "✦" : "◆"}</span>{stat}</button>)}</div></section>}
    {!review && npcAttack && <section className="chooser npcChoicePanel" aria-live="polite"><SecondStrikeNotice accepted={state.secondStrike?.accepted} /><h2>{comparisonActionText(npcAttack.stat, factionActor(INFO[active.factionId].name), state.players.find((player) => player.id === npcAttack.targetPlayerId)?.controller === "human" ? "your forces" : factionForces(INFO[state.players.find((player) => player.id === npcAttack.targetPlayerId)!.factionId].name), true)}</h2><p>The chosen piles are highlighted. Resolve the action to reveal any hidden opposing cards.</p><button onClick={() => attack(npcAttack.targetPlayerId, npcAttack.targetUnitId, { attackerUnitId: npcAttack.attackerUnitId, stat: npcAttack.stat })}>Who will win?</button></section>}
    {!review && state.phase === "replenish" && pending?.controller === "human" && <section className="chooser replenishmentPanel"><div className="replenishmentHeading"><div><p className="kicker">VICTORIOUS PLAYER</p><b>Replenish your army?</b></div></div><div className="replenishmentChoices replenishmentActions"><button onClick={() => applyReplenishment("skip")}>Skip</button>{pending.unused.length > 0 && <button onClick={() => applyReplenishment("draw")}><b>Draw hidden reserve card</b><small>{pending.unused.length} cards remain in reserve.</small></button>}</div>{pending.discard.some(card => !card.mercenary) && <><p>Choose one of your defeated cards to return face down as a new standalone unit:</p><div className="recoveryCards">{pending.discard.filter(card => !card.mercenary).map(card => <button key={card.id} className="bareCardButton" aria-label={`Recover ${card.name}`} onClick={() => applyReplenishment("draw", card.id)}><MasterCardView card={card} visible /></button>)}</div></>}</section>}
    {winner && !review && <section className="victory"><EparchCrownMark /><p className="kicker">VICTORY</p><h2>{winner.controller === "human" ? "You eliminated your opponent's heir!" : `${INFO[winner.factionId].name} are victorious!`}</h2><a className="buttonLink" href="/master">Play Again</a></section>}
    {eliminationPending && !review && <EliminatedGamePrompt onContinue={() => setWatchAfterElimination(true)} onEnd={endEliminatedGame} />}
    <details className="history"><summary>Game record</summary><small style={{display:"block",color:"var(--muted)",marginTop:-6,marginBottom:12}}>Master · Round {state.round} · Seed {state.random.seed}</small>{history.length ? <ol>{history.map((line, index) => <li key={`${index}-${line}`}>{line}</li>)}</ol> : <p>No attacks yet.</p>}<div className="toolbar" style={{justifyContent:"flex-start",flexWrap:"nowrap",overflowX:"auto",marginTop:16}}><button className="iconButton" onClick={() => navigator.clipboard?.writeText(state.random.seed)}>Copy Seed</button><button className="iconButton" onClick={() => setHelp(true)}>Rules</button><FeedbackButton diagnostics={feedbackDiagnostics} /><a className="iconButton linkButton" href="/master">Leave</a></div></details>
      <footer className="abandonGameFooter"><button className="secondary" onClick={() => { if (window.confirm("Abandon this game? Your saved game will be deleted.")) endEliminatedGame(); }}>Abandon this game</button></footer>
    {help && <MasterHelp effectsMode={state.effectsMode ?? "off"} onClose={() => setHelp(false)} />}
  </main>;
}

function MasterUnit({ cards, showPrivateCards = false, enabled, selected, highlighted, badge, onClick }: { cards: MasterCard[]; showPrivateCards?: boolean; enabled: boolean; selected: boolean; highlighted: boolean; badge: string; onClick: () => void }) {
  return <InspectionButton cards={cards.filter(card => showPrivateCards || card.face === "up").map(card => ({ ...card, image: artwork(card) }))} type="button" className={`masterUnit ${enabled ? "selectableUnit" : ""} ${selected || highlighted ? "selectedUnit" : ""}`} disabled={!enabled} onClick={onClick} aria-label={enabled ? `Select ${badge} (${cards.length} card${cards.length === 1 ? "" : "s"})` : undefined}><span className="unitBadge">{badge === "Heir" || badge === "Eliminated" ? badge : `${cards.length} card${cards.length === 1 ? "" : "s"}`}</span><span className="unitCards">{cards.slice(-3).map((card) => <MasterCardView key={card.id} card={card} visible={showPrivateCards || card.face === "up"} />)}</span>{cards.length > 3 && <span className="unitOverflow">+{cards.length - 3} more</span>}</InspectionButton>;
}

function MasterPlayerArea({ player, active, attackerId, highlightIds, allowedAttackers, targetIds, onUnit }: { player: MasterPlayer; active: boolean; attackerId?: string; highlightIds: Set<string>; allowedAttackers: Set<string>; targetIds: Set<string>; onUnit: (id: string) => void }) {
  const enabled = (id: string) => allowedAttackers.has(id) || targetIds.has(id);
  return <section className={`playerArea amateurPlayer masterPlayer faction-${player.factionId} ${player.controller === "human" ? "humanArea" : "npcArea"} ${player.eliminated ? "eliminated" : ""}`}>
    <header><FactionPortrait factionId={player.factionId} leader={player.heir} compact /><div><h2>{playerLabel(player)}</h2><small>{player.eliminated ? "Heir eliminated" : `${masterArmySize(player)} army cards · ${player.army.length} piles · ${player.discard.length} discarded`}</small></div>{active && !player.eliminated && <span className="selectorBadge">Active</span>}</header>
    <div className="masterHeir"><MasterUnit cards={[player.heir]} enabled={enabled(player.heir.id)} selected={attackerId === player.heir.id} highlighted={highlightIds.has(player.heir.id)} badge={player.eliminated ? "Eliminated" : "Heir"} onClick={() => onUnit(player.heir.id)} /></div>
    <div className="masterArmy">{player.army.map((pile, index) => <MasterUnit key={pile.id} cards={pile.cards} showPrivateCards={player.controller === "human"} enabled={enabled(pile.id)} selected={attackerId === pile.id} highlighted={highlightIds.has(pile.id)} badge={`Pile ${index + 1}`} onClick={() => onUnit(pile.id)} />)}</div>
    {player.discard.length > 0 && <details className="discardViewer"><summary>View discard pile ({player.discard.length})</summary><div>{player.discard.map((card) => <InspectionButton key={card.id} cards={[{ ...card, image: artwork(card) }]} className="bareCardButton"><MasterCardView card={card} visible /></InspectionButton>)}</div></details>}
  </section>;
}

function MasterReviewPanel({ review, state, onContinue }: { review: MasterReview; state: MasterState; onContinue: () => void }) {
  const attackerPlayer = state.players.find((player) => player.id === review.attackerPlayerId)!;
  const targetPlayer = state.players.find((player) => player.id === review.targetPlayerId)!;
  const high = Math.max(...review.scores.map((score) => score.total));
  const winnerId = review.tie ? undefined : review.winnerId ?? review.scores.find((score) => score.total === high)?.playerId;
  const headline = review.cancelReason === "interrupt" ? interruptedOutcomeText(review.stat, review.interruptedBy) : review.cancelReason === "immunity" ? "Conversion cancelled: the target is immune." : masterRoundOutcomeText(state.players, winnerId, [review.attackerPlayerId, review.targetPlayerId], review.stat, review.tie);
  return <section className="comparisonStage amateurReview masterReview" aria-live="polite"><header><h2>{headline}</h2>{review.secondStrike && <p><strong>Second strike: {review.tie ? "the attempt ended without eliminating either side." : "the losing side is eliminated in full."}</strong></p>}{Boolean(review.guarantees?.length) && <p>One-time guarantee used{new Set(review.guarantees).size > 1 ? " by both sides; they cancel." : "."}</p>}</header><ComparisonHighlights>{[
    { player: attackerPlayer, cards: review.attacker, unitId: review.attackerUnitId, role: masterActionLanguage(review.stat).actor },
    { player: targetPlayer, cards: review.target, unitId: review.targetUnitId, role: masterActionLanguage(review.stat).target },
  ].map(({ player, cards, unitId, role }) => {
    const score = review.scores.find((entry) => entry.unitId === unitId)!;
    const result = review.cancelReason ? "Cancelled" : review.tie ? "Tied" : score.playerId === winnerId ? "Winner" : "Defeated";
    return <article key={`${player.id}-${unitId}`} className={`comparisonCard masterComparison result-${result.toLowerCase()} ${player.controller === "human" ? "comparisonYours" : ""}`}><div className="comparisonOwner"><b>{role} · {player.controller === "human" ? <strong className="youLabel">You</strong> : INFO[player.factionId].name} · {cards.length} card{cards.length === 1 ? "" : "s"}</b></div><div className="reviewPileCards">{cards.map((card) => <InspectionButton key={card.id} cards={[{ ...card, image: artwork(card) }]} className="bareCardButton"><ComparisonStatCard card={card} stat={review.stat} result={result} pile={cards.length > 1}><MasterCardView card={card} visible defeated={result === "Defeated"} /></ComparisonStatCard></InspectionButton>)}</div><ComparisonScoreDetail cards={cards} stat={review.stat} score={score} cancelled={Boolean(review.cancelReason)} guarantees={review.guarantees} playerId={player.id} winnerId={winnerId} effectDecided={Boolean(winnerId && review.scores.some(entry => entry.playerId !== winnerId && entry.total >= (review.scores.find(entry => entry.playerId === winnerId)?.total ?? Infinity)))} /></article>;
  })}</ComparisonHighlights><button className="reviewContinue" onClick={onContinue}>Continue</button></section>;
}

function MasterHelp({ onClose, effectsMode }: { onClose: () => void; effectsMode: MasterEffectsMode }) {
  return <div className="modalShade" role="dialog" aria-modal="true"><section className="modal beginnerRules"><button className="modalClose" onClick={onClose}>×</button><div className="beginnerRulesText"><p className="kicker">THE ROCK CHURCH OF LALIBELA</p><h2>Master Rules</h2><ol><li>Choose a Leader heir before the deal. Unchosen Leader cards return to the deck as People and may appear in your twenty-card army.</li><li>Arrange each pile with at most one Place, any number of People, and any number of Things in that order. People and Places may stand alone. Two or more People may share a pile only in a Place. Objects must be given to a Person. You can inspect every card in your own piles. Opponents’ cards are hidden until revealed.</li><li>With Strength, you attack opposing forces. With Zeal, you attempt to convert some of them. With Wealth, you attempt to influence some of them with your wealth. Your chosen heir may initiate a comparison only after every army card is gone.</li><li>Every pile uses the combined statistic of all its cards. The losing pile is discarded in full; tied piles survive face up.</li><li>An enemy heir is protected until every army pile is gone.</li><li>After a non-tied win, the victorious player may recover one of their own defeated cards, draw one hidden reserve card, or skip. A recovered or drawn card returns face down as a new standalone unit, up to your army limit.</li><li>{SECOND_STRIKE_RULE}</li><li>Standard play ends when the first heir is eliminated. Long play continues until only one heir remains.</li></ol>{effectsMode === "on" ? <p className="note">Revealed cards may grant printed bonuses and one-time actions. Most actions become available on your next turn. When a comparison pauses, the active player gets the first effect opportunity and play proceeds clockwise. With Nile Floods, roll the Flood dice before choosing a guarantee.</p> : <p className="note">Effects Off uses the Core rules without printed card powers.</p>}</div><ReadingCardGuide effects /></section></div>;
}

