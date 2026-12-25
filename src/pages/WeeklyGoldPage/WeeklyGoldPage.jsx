import { useEffect, useMemo, useRef, useState } from "react";
import styles from "./WeeklyGoldPage.module.css";
import endContentData from "../../part2/endContentGold.json";
import { DESIGNATED_GOLD_CHARACTER_COUNT, MAX_END_GOLD_RUNS } from "../../part2/goldPolicy.js";
import { canSelectOption, classifyEntry, cleanText, compareGoldOptions, getOptimalRaidSelection, parsePart2GoldOptions, parseRosterCharacters } from "./part2GoldOptions.js";

const MAX_GOLD_CHARACTERS = DESIGNATED_GOLD_CHARACTER_COUNT;
const MAX_RAIDS_PER_CHARACTER = MAX_END_GOLD_RUNS;
const raidGoldOptions = parsePart2GoldOptions(endContentData);
const canUseGoldOptions = raidGoldOptions.some((item) => item.totalGold > 0 && Number.isFinite(item.minCombatPower));

export default function WeeklyGoldPage() {
  const [searchKeyword, setSearchKeyword] = useState("");
  const [rosterCharacters, setRosterCharacters] = useState([]);
  const [selectedCharacterIds, setSelectedCharacterIds] = useState([]);
  const [selections, setSelections] = useState({});
  const [bonusSelections, setBonusSelections] = useState({});
  const [isRosterLoading, setIsRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState("");
  const [selectionMessage, setSelectionMessage] = useState("");
  const [searchedName, setSearchedName] = useState("");
  const powerRequests = useRef(new Map());

  // Siblings currently omits CombatPower. Fetch only the selected characters,
  // and reuse an existing request if an extra card is deselected and reselected.
  function loadSelectedPowers(characters, requests) {
    for (const character of characters) {
      if (character.combatPower !== null || requests.has(character.id)) continue;
      requests.set(character.id, true);
      const query = new URLSearchParams({ name: character.characterName, view: "power" });
      fetch(`/api/roster?${query}`).then(async response => response.ok ? response.json() : null)
        .catch(() => null).then(profile => {
          if (powerRequests.current !== requests) return;
          setRosterCharacters(current => current.map(item => {
            if (item.id !== character.id) return item;
            const received = Number.isFinite(profile?.combatPower) && profile.combatPower > 0 &&
              (!item.serverName || item.serverName === profile.serverName);
            return { ...item, combatPower: received ? profile.combatPower : item.combatPower, powerChecked: true };
          }));
        });
    }
  }

  const selectedCharacters = useMemo(
    () => selectedCharacterIds.map((id) => rosterCharacters.find((character) => character.id === id)).filter(Boolean),
    [rosterCharacters, selectedCharacterIds],
  );

  useEffect(() => {
    loadSelectedPowers(selectedCharacters, powerRequests.current);
    if (!selectedCharacters.length || !raidGoldOptions.length) return;
    setSelections((current) => {
      const next = { ...current };
      selectedCharacters.forEach((character) => {
        if (Number.isFinite(character.combatPower) && !Array.isArray(next[character.id])) next[character.id] = getOptimalRaidSelection(character, raidGoldOptions, "total");
      });
      return next;
    });
  }, [selectedCharacters]);

  const characterTotals = useMemo(() => {
    const totals = {};
    selectedCharacters.forEach((character) => {
      const selected = selections[character.id] || Array(MAX_RAIDS_PER_CHARACTER).fill("");
      const bonusChecked = bonusSelections[character.id] || Array(MAX_RAIDS_PER_CHARACTER).fill(false);
      totals[character.id] = selected.reduce((sum, raidId, slotIndex) => {
        const option = raidGoldOptions.find((item) => item.id === raidId);
        if (!canSelectOption(character, option)) return sum;
        return {
          tradable: sum.tradable + option.tradableGold,
          bound: sum.bound + option.boundGold,
          bonusCost: sum.bonusCost + (bonusChecked[slotIndex] ? option.bonusCost : 0),
          total: sum.total + option.totalGold,
        };
      }, { tradable: 0, bound: 0, bonusCost: 0, total: 0 });
    });
    return totals;
  }, [selectedCharacters, selections, bonusSelections]);

  const rosterTotals = useMemo(
    () => Object.values(characterTotals).reduce((sum, value) => ({
      tradable: sum.tradable + value.tradable,
      bound: sum.bound + value.bound,
      bonusCost: sum.bonusCost + value.bonusCost,
      total: sum.total + value.total,
    }), { tradable: 0, bound: 0, bonusCost: 0, total: 0 }),
    [characterTotals],
  );

  const bonusSelectionState = useMemo(() => {
    let eligibleCount = 0;
    let checkedCount = 0;
    selectedCharacters.forEach((character) => {
      const selected = selections[character.id] || Array(MAX_RAIDS_PER_CHARACTER).fill("");
      const checked = bonusSelections[character.id] || Array(MAX_RAIDS_PER_CHARACTER).fill(false);
      selected.forEach((raidId, slotIndex) => {
        const option = raidGoldOptions.find((item) => item.id === raidId);
        if (!option || option.bonusCost <= 0) return;
        eligibleCount += 1;
        if (checked[slotIndex]) checkedCount += 1;
      });
    });
    return {
      hasEligible: eligibleCount > 0,
      allChecked: eligibleCount > 0 && checkedCount === eligibleCount,
    };
  }, [selectedCharacters, selections, bonusSelections]);

  async function handleRosterSearch(event) {
    event?.preventDefault();
    const name = cleanText(searchKeyword);
    if (!name || isRosterLoading) return;
    setIsRosterLoading(true);
    setRosterError("");
    setSelectionMessage("");
    try {
      const response = await fetch(`/api/roster?name=${encodeURIComponent(name)}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || payload?.detail || "원정대 정보를 불러오지 못했습니다.");
      const characters = parseRosterCharacters(payload?.characters);
      if (!characters.length) throw new Error("원정대 캐릭터를 찾지 못했습니다.");
      powerRequests.current = new Map();
      setRosterCharacters(characters);
      setSearchedName(name);
      setSelectedCharacterIds(characters.slice(0, MAX_GOLD_CHARACTERS).map((character) => character.id));
      setSelections({});
      setBonusSelections({});
    } catch (error) {
      powerRequests.current = new Map();
      setRosterCharacters([]);
      setSelectedCharacterIds([]);
      setSelections({});
      setBonusSelections({});
      setSearchedName(name);
      setRosterError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsRosterLoading(false);
    }
  }

  function toggleGoldCharacter(characterId) {
    setSelectionMessage("");
    setSelectedCharacterIds((current) => {
      if (current.includes(characterId)) return current.filter((id) => id !== characterId);
      if (current.length >= MAX_GOLD_CHARACTERS) {
        setSelectionMessage(`계산기에서는 최대 ${MAX_GOLD_CHARACTERS}명까지 선택할 수 있습니다.`);
        return current;
      }
      return [...current, characterId];
    });
  }

  function clearBonusSelection(characterId, slotIndex) {
    setBonusSelections((current) => {
      const next = [...(current[characterId] || Array(MAX_RAIDS_PER_CHARACTER).fill(false))];
      next[slotIndex] = false;
      return { ...current, [characterId]: next };
    });
  }

  function toggleBonusSelection(characterId, slotIndex) {
    setBonusSelections((current) => {
      const next = [...(current[characterId] || Array(MAX_RAIDS_PER_CHARACTER).fill(false))];
      next[slotIndex] = !next[slotIndex];
      return { ...current, [characterId]: next };
    });
  }

  function toggleAllBonusSelections() {
    if (!bonusSelectionState.hasEligible) return;
    const nextChecked = !bonusSelectionState.allChecked;
    const next = {};
    selectedCharacters.forEach((character) => {
      const selected = selections[character.id] || Array(MAX_RAIDS_PER_CHARACTER).fill("");
      next[character.id] = selected.map((raidId) => {
        const option = raidGoldOptions.find((item) => item.id === raidId);
        return Boolean(option && option.bonusCost > 0 && nextChecked);
      });
    });
    setBonusSelections(next);
  }

  function handleRaidNameChange(character, slotIndex, raidName) {
    const characterId = character.id;
    clearBonusSelection(characterId, slotIndex);
    setSelections((current) => {
      const next = [...(current[characterId] || Array(MAX_RAIDS_PER_CHARACTER).fill(""))];
      if (!raidName) {
        next[slotIndex] = "";
        return { ...current, [characterId]: next };
      }
      for (let index = 0; index < next.length; index += 1) {
        if (index === slotIndex) continue;
        const selectedOption = raidGoldOptions.find((option) => option.id === next[index]);
        if (selectedOption?.raidName === raidName) next[index] = "";
      }
      const bestDifficulty = raidGoldOptions
        .filter((option) => option.raidName === raidName && canSelectOption(character, option))
        .sort((a, b) => Number(classifyEntry(character, b) === "eligible") -
          Number(classifyEntry(character, a) === "eligible") || compareGoldOptions(a, b))[0];
      next[slotIndex] = bestDifficulty?.id || "";
      return { ...current, [characterId]: next };
    });
  }

  function handleDifficultyChange(characterId, slotIndex, raidId) {
    clearBonusSelection(characterId, slotIndex);
    setSelections((current) => {
      const next = [...(current[characterId] || Array(MAX_RAIDS_PER_CHARACTER).fill(""))];
      next[slotIndex] = raidId;
      return { ...current, [characterId]: next };
    });
  }

  function resetSelections(mode = "total") {
    const defaults = {};
    selectedCharacters.forEach((character) => {
      defaults[character.id] = getOptimalRaidSelection(character, raidGoldOptions, mode);
    });
    if (selectedCharacters.length && !Object.values(defaults).some((choices) => choices.some(Boolean))) {
      setSelectionMessage("자동 추천에 필요한 입장 조건을 확인하지 못했어요. 금액이 확인된 난이도는 수동으로 비교할 수 있습니다.");
      return;
    }
    const verified = Object.fromEntries(Object.entries(defaults).filter(([, choices]) => choices.some(Boolean)));
    setSelectionMessage(Object.keys(verified).length < selectedCharacters.length ?
      "입장 조건을 확인할 수 있는 캐릭터만 자동 추천을 적용했어요." : "");
    setSelections((current) => ({ ...current, ...verified }));
    setBonusSelections((current) => Object.fromEntries(
      Object.entries(current).filter(([id]) => !Object.hasOwn(verified, id)),
    ));
  }

  function renderRosterCharacter(character) {
    const checked = selectedCharacterIds.includes(character.id);
    const selectionLocked = !checked && selectedCharacterIds.length >= MAX_GOLD_CHARACTERS;
    return (
      <label key={character.id} className={`${styles.rosterCharacter} ${checked ? styles.rosterCharacterSelected : ""} ${selectionLocked ? styles.rosterCharacterLocked : ""}`}>
        <input type="checkbox" checked={checked} onChange={() => toggleGoldCharacter(character.id)} />
        <span className={styles.rosterCheck}>{checked ? "✓" : ""}</span>
        <span className={styles.rosterCharacterInfo}><strong>{character.characterName}</strong><small>{character.className || "-"} · Lv. {character.level || "-"}</small></span>
      </label>
    );
  }

  const primaryRosterCharacters = rosterCharacters.slice(0, MAX_GOLD_CHARACTERS);
  const extraRosterCharacters = rosterCharacters.slice(MAX_GOLD_CHARACTERS);

  return (
    <main className={styles.page}>
      <div className={styles.backdrop} />
      <div className={styles.content}>
        <header className={styles.topHeader}>
          <div>
            <p className={styles.eyebrow}>LostArk Weekly Planner</p>
            <h1>Stick Over Flow</h1>
            <div className={styles.metaLine}>
              <span>2부 · 다음 업데이트 예정 기준</span>
              <span>{canUseGoldOptions ? "공식 보상표" : "보상표 확인 전"}</span>
            </div>
          </div>
        </header>

        <section className={styles.sectionHeader}>
          <div>
            <h2>원정대 주간 골드</h2>
            <p>캐릭터당 최대 2개의 엔드 콘텐츠 예상 골드를 유통·귀속으로 나눠 계산합니다.</p>
          </div>
        </section>

        <form className={styles.searchPanel} onSubmit={handleRosterSearch}>
          <label className={styles.searchLabel}>캐릭터 검색
            <input type="text" value={searchKeyword} onChange={(event) => setSearchKeyword(event.target.value)} placeholder="캐릭터명을 직접 입력하세요" autoComplete="off" disabled={isRosterLoading} />
          </label>
          <button className={styles.searchButton} type="submit" disabled={isRosterLoading || !cleanText(searchKeyword)}>{isRosterLoading ? "조회 중" : "원정대 조회"}</button>
          <span className={styles.searchHint}>다음 업데이트 예정 기준으로 레이드 입장 전투력만 비교합니다. 동료 모드 해금은 게임에서 확인하세요.</span>
        </form>

        <section className={styles.summaryGrid} aria-label="주간 골드 요약">
          <SummaryCard label="조회 캐릭터" value={searchedName || "-"} />
          <SummaryCard label="계산기 선택" value={`${selectedCharacters.length}/${MAX_GOLD_CHARACTERS}명`} />
          <SummaryCard label="유통 골드" value={canUseGoldOptions ? `${formatGold(rosterTotals.tradable)} G` : "—"} tone="tradable" />
          <SummaryCard label="귀속 골드" value={canUseGoldOptions ? `${formatGold(rosterTotals.bound)} G` : "—"} tone="bound" />
          <SummaryCard label="총합" value={canUseGoldOptions ? `${formatGold(rosterTotals.total)} G` : "—"} emphasis />
        </section>

        {rosterError ? <StatePanel message={rosterError} error /> : null}
        {!searchedName && !isRosterLoading ? <StatePanel message="캐릭터명을 입력하고 원정대 조회를 눌러주세요." /> : null}

        {rosterCharacters.length > 0 ? (
          <section className={styles.rosterPanel}>
            <div className={styles.rosterPanelHeader}><div><h3>계산할 캐릭터 선택</h3><p>기본값은 아이템 레벨 상위 6명이며, 게임 내 골드 지정 여부와는 별개입니다.</p></div><strong>{selectedCharacters.length}/{MAX_GOLD_CHARACTERS}</strong></div>
            <div className={styles.rosterList}>{primaryRosterCharacters.map(renderRosterCharacter)}</div>
            {extraRosterCharacters.length > 0 ? (
              <details className={styles.rosterMore}>
                <summary className={styles.rosterMoreButton}>
                  <span className={styles.rosterMoreClosed}>보유 캐릭터 {extraRosterCharacters.length}명 더 보기</span>
                  <span className={styles.rosterMoreOpen}>추가 캐릭터 접기</span>
                  <span className={styles.rosterMoreChevron} aria-hidden="true">⌄</span>
                </summary>
                <div className={`${styles.rosterList} ${styles.rosterExtraList}`}>{extraRosterCharacters.map(renderRosterCharacter)}</div>
              </details>
            ) : null}
            {selectionMessage ? <p className={styles.selectionMessage}>{selectionMessage}</p> : null}
          </section>
        ) : null}

        {!canUseGoldOptions ? <StatePanel message="2부 입장 조건·보상표 확인 전입니다. 이전 시즌의 골드 수치로 대신 계산하지 않아요." /> : null}
        {canUseGoldOptions && raidGoldOptions.some((option) => option.totalGold === null || option.minCombatPower === null) ?
          <StatePanel message="확인되지 않은 일부 난이도는 골드 계산 대상에서 제외됩니다." /> : null}

        {selectedCharacters.length > 0 && canUseGoldOptions ? (
          <>
            <section className={styles.characterGrid}>
              {selectedCharacters.map((character) => {
                const selected = selections[character.id] || Array(MAX_RAIDS_PER_CHARACTER).fill("");
                const bonusChecked = bonusSelections[character.id] || Array(MAX_RAIDS_PER_CHARACTER).fill(false);
                const isPowerPending = character.combatPower === null && !character.powerChecked;
                const availableOptions = isPowerPending ? [] : raidGoldOptions.filter((option) => canSelectOption(character, option));
                const availableRaidNames = getAvailableRaidNames(availableOptions);
                const totals = characterTotals[character.id] || { tradable: 0, bound: 0, bonusCost: 0, total: 0 };
                return (
                  <article key={character.id} className={styles.characterCard}>
                    <header className={styles.characterHeader}>
                      <div>
                        <div className={styles.characterTitleLine}><h3>{character.characterName}</h3>{character.className ? <span className={styles.classBadge}>{character.className}</span> : null}</div>
                        <div className={styles.characterMeta}><span>Lv. {character.level || "-"}</span><span>전투력 {character.combatPower?.toLocaleString("ko-KR") ?? (character.powerChecked ? "미확인 · 수동 비교" : "조회 중")}</span>{character.serverName ? <span>{character.serverName}</span> : null}</div>
                      </div>
                      <div className={styles.characterGoldBreakdown}>
                        <span><small>유통</small><strong>{formatGold(totals.tradable)}</strong></span>
                        <span><small>귀속</small><strong>{formatGold(totals.bound)}</strong></span>
                        <span className={styles.characterBonusCost}><small>더보기 비용</small><strong>{formatGold(totals.bonusCost)}</strong></span>
                        <span className={styles.characterGoldTotal}><small>총합</small><strong>{formatGold(totals.total)} G</strong></span>
                      </div>
                    </header>

                    <div className={styles.raidSlots}>
                      {Array.from({ length: MAX_RAIDS_PER_CHARACTER }, (_, slotIndex) => {
                        const currentOption = availableOptions.find((option) => option.id === selected[slotIndex]);
                        const selectedRaidNames = selected.filter((_, index) => index !== slotIndex).map((id) => raidGoldOptions.find((option) => option.id === id)?.raidName).filter(Boolean);
                        const difficultyOptions = currentOption ? availableOptions.filter((option) => option.raidName === currentOption.raidName).sort((a, b) => b.minCombatPower - a.minCombatPower || compareGoldOptions(a, b)) : [];
                        const canCheckBonus = Boolean(currentOption && currentOption.bonusCost > 0);
                        return (
                          <div key={`${character.id}-${slotIndex}`} className={styles.raidSlot}>
                            <div className={styles.raidSelectPair}>
                              <label className={styles.selectField}>
                                <span>레이드</span>
                                <select value={currentOption?.raidName || ""} onChange={(event) => handleRaidNameChange(character, slotIndex, event.target.value)} disabled={!canUseGoldOptions || isPowerPending}>
                                  <option value="">선택 안 함</option>
                                  {availableRaidNames.map((raidName) => <option key={raidName} value={raidName} disabled={selectedRaidNames.includes(raidName)}>{raidName}</option>)}
                                </select>
                              </label>
                              <label className={styles.selectField}>
                                <span>난이도</span>
                                <select value={currentOption?.id || ""} onChange={(event) => handleDifficultyChange(character.id, slotIndex, event.target.value)} disabled={!canUseGoldOptions || !currentOption}>
                                  {!currentOption ? <option value="">레이드 먼저 선택</option> : null}
                                  {difficultyOptions.map((option) => <option key={option.id} value={option.id}>{option.mode} {option.difficulty} · {formatGold(option.totalGold)} G{classifyEntry(character, option) === "unknown" ? " · 전투력 미확인" : ""}</option>)}
                                </select>
                              </label>
                            </div>
                            <label className={`${styles.bonusCheck} ${!canCheckBonus ? styles.bonusCheckDisabled : ""}`}>
                              <input type="checkbox" checked={Boolean(bonusChecked[slotIndex]) && canCheckBonus} onChange={() => toggleBonusSelection(character.id, slotIndex)} disabled={!canCheckBonus} />
                              <span className={styles.bonusCheckBox}>{bonusChecked[slotIndex] && canCheckBonus ? "✓" : ""}</span>
                              <span>유료 더보기</span>
                              <strong>{canCheckBonus ? `${formatGold(currentOption.bonusCost)} G` : "-"}</strong>
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </section>

            <footer className={styles.totalBar}>
              <div className={styles.totalBreakdown}>
                <span><small>유통 골드</small><strong>{formatGold(rosterTotals.tradable)} G</strong></span>
                <span><small>귀속 골드</small><strong>{formatGold(rosterTotals.bound)} G</strong></span>
                <span className={styles.totalBonusCost}><small>더보기 비용</small><strong>{formatGold(rosterTotals.bonusCost)} G</strong></span>
                <span className={styles.totalGrand}><small>총합</small><strong>{formatGold(rosterTotals.total)} G</strong></span>
              </div>
              <div className={styles.resetButtonGroup}>
                <button type="button" className={styles.resetButton} onClick={() => resetSelections("total")}>최대 골드 기준</button>
                <button type="button" className={styles.resetButton} onClick={toggleAllBonusSelections} disabled={!bonusSelectionState.hasEligible} aria-pressed={bonusSelectionState.allChecked}>{bonusSelectionState.allChecked ? "전부 더보기 끄기" : "전부 더보기"}</button>
                <button type="button" className={styles.resetButton} onClick={() => resetSelections("tradable")}>유통 골드 기준</button>
              </div>
            </footer>
          </>
        ) : null}
      </div>
    </main>
  );
}

function SummaryCard({ label, value, emphasis = false, tone = "" }) {
  return <article className={`${styles.summaryCard} ${emphasis ? styles.summaryCardEmphasis : ""} ${tone === "tradable" ? styles.summaryCardTradable : ""} ${tone === "bound" ? styles.summaryCardBound : ""}`}><span>{label}</span><strong>{value}</strong></article>;
}

function StatePanel({ message, error = false }) {
  return <section className={`${styles.statePanel} ${error ? styles.errorState : ""}`}>{cleanText(message)}</section>;
}

function getAvailableRaidNames(options) {
  const bestGoldByRaid = new Map();
  options.forEach((option) => { if (option.totalGold > (bestGoldByRaid.get(option.raidName) || 0)) bestGoldByRaid.set(option.raidName, option.totalGold); });
  return [...bestGoldByRaid.entries()].sort((a, b) => b[1] - a[1]).map(([raidName]) => raidName);
}

function formatGold(value) { return Math.trunc(Number(value) || 0).toLocaleString("ko-KR"); }
