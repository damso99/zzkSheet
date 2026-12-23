import CharacterEngravingList from "./CharacterEngravingList.jsx";
import { CHARACTER_PLACEHOLDER_IMAGE, displayValue, getOptionGrade } from "../utils/characterParser.js";

export default function CharacterEquipmentGrid({ equipment = [], engravings = [], styles }) {
  const gearItems = equipment.filter((item) => item.category === "gear");
  const accessoryItems = equipment.filter((item) => item.category === "accessory");
  const braceletItems = equipment.filter((item) => item.category === "bracelet");

  if (!gearItems.length && !accessoryItems.length && !braceletItems.length && !engravings.length) {
    return <p className={styles.modalEmpty}>장비 정보 없음</p>;
  }

  return (
    <div className={styles.equipmentStack}>
      <div className={styles.equipmentLayout}>
        <div className={styles.equipmentMainColumn}>
          <EquipmentSection title="장비" items={gearItems} styles={styles} emptyMessage="장비 정보 없음" />
          {engravings.length ? (
            <section className={styles.equipmentEngravingSection}>
              <header className={styles.equipmentSectionHeader}>
                <div>
                  <h3>각인</h3>
                  <span>{engravings.length}개</span>
                </div>
              </header>
              <CharacterEngravingList engravings={engravings} styles={styles} />
            </section>
          ) : null}
        </div>
        <div className={styles.equipmentSideColumn}>
          <EquipmentSection title={accessoryItems.some((item) => /^(?:보구|성물|인장)$/.test(item.type)) ? "장신구 · 보구" : "장신구"} items={accessoryItems} styles={styles} emptyMessage="장신구 정보 없음" />
          <EquipmentSection title="팔찌" items={braceletItems} styles={styles} emptyMessage="팔찌 정보 없음" />
        </div>
      </div>
    </div>
  );
}

function EquipmentSection({ title, items, styles, emptyMessage }) {
  return (
    <section className={styles.equipmentSection}>
      <header className={styles.equipmentSectionHeader}>
        <div>
          <h3>{title}</h3>
          <span>{items.length}개</span>
        </div>
      </header>

      {items.length ? (
        <div className={styles.equipmentGrid}>
          {items.map((item, index) => (
            <EquipmentCard key={`${item.type}-${item.name}-${index}`} item={item} styles={styles} />
          ))}
        </div>
      ) : (
        <p className={styles.equipmentEmpty}>{emptyMessage}</p>
      )}
    </section>
  );
}

function EquipmentCard({ item, styles }) {
  if (isAbilityStoneItem(item)) {
    return <AbilityStoneCard item={item} styles={styles} />;
  }

  if (isOrbItem(item)) {
    return <OrbCard item={item} styles={styles} />;
  }

  return <NormalEquipmentCard item={item} styles={styles} />;
}

function NormalEquipmentCard({ item, styles }) {
  const isAccessoryOption = isAccessoryItem(item);
  const quality = String(item.quality ?? "").trim();
  const shouldShowQuality = /^\d+$/.test(quality) && Number(quality) <= 100 &&
    !isAbilityStoneItem(item) && item.category !== "bracelet";

  return (
    <article className={styles.equipmentCard}>
      <img className={styles.itemIcon} src={item.icon || CHARACTER_PLACEHOLDER_IMAGE} alt="" onError={replaceWithPlaceholder} />
      <div className={styles.itemBody}>
        <h4>{displayValue(item.name)}</h4>
        <div className={styles.itemBadges}>
          <span>{displayValue(item.type)}</span>
          <span>{displayValue(item.grade)}</span>
          {shouldShowQuality ? <span>품질 {quality}</span> : null}
          {item.enhancement ? <span>강화 {item.enhancement}</span> : null}
          {item.enhancementTier > 0 ? <span>강화 등급 {item.enhancementTier}</span> : null}
          {item.enchantLevel > 0 ? <span>마력 주입 {item.enchantLevel}</span> : null}
        </div>

        {item.options?.length ? (
          <div className={styles.equipmentOptions}>
            {isAccessoryOption ? (
              <AccessoryOptionSummary options={item.options} styles={styles} />
            ) : (
              <>
                <strong>부가 옵션</strong>
                <ul className={styles.equipmentOptionList}>
                  {item.options.map((option, index) => (
                    <li key={`${option}-${index}`}>{option}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function AccessoryOptionSummary({ options, styles }) {
  return (
    <div className={styles.accessoryOptionSummary} aria-label="악세서리 옵션 요약">
      {options.map((option, index) => {
        const grade = getOptionGrade(option);
        const badgeClassName = `${styles.optionGradeBadge} ${getOptionGradeClassName(grade, styles)}`;

        return (
          <span key={`${option}-${index}`} className={styles.accessoryOptionItem}>
            <span className={styles.accessoryOptionText}>{option}</span>
            <span className={badgeClassName}>{grade}</span>
          </span>
        );
      })}
    </div>
  );
}

function getOptionGradeClassName(grade, styles) {
  if (grade === "상") return styles.optionGradeHigh;
  if (grade === "중") return styles.optionGradeMiddle;
  return styles.optionGradeLow;
}

function AbilityStoneCard({ item, styles }) {
  const basicEffects = item.abilityStone?.basicEffects || [];
  const engravings = item.abilityStone?.engravings || [];

  return (
    <article className={`${styles.equipmentCard} ${styles.abilityStoneCard}`}>
      <img className={styles.itemIcon} src={item.icon || CHARACTER_PLACEHOLDER_IMAGE} alt="" onError={replaceWithPlaceholder} />
      <div className={styles.itemBody}>
        <h4>{displayValue(item.name)}</h4>
        <div className={styles.itemBadges}>
          <span>{displayValue(item.type)}</span>
          <span>{displayValue(item.grade)}</span>
        </div>

        {basicEffects.length ? (
          <div className={styles.abilityStoneEffects}>
            {basicEffects.map((effect, index) => (
              <span key={`${effect}-${index}`}>{effect}</span>
            ))}
          </div>
        ) : null}
      </div>

      {engravings.length ? (
        <ul className={styles.abilityStoneEngravings}>
          {engravings.map((engraving, index) => {
            const isNegative = engraving.name.includes("감소") || engraving.isNegative;
            const className = isNegative
              ? `${styles.abilityStoneEngraving} ${styles.abilityStoneEngravingNegative}`
              : styles.abilityStoneEngraving;

            return (
              <li key={`${engraving.name}-${index}`} className={className}>
                <span>{engraving.name}</span>
                <strong>{displayValue(engraving.level)}</strong>
              </li>
            );
          })}
        </ul>
      ) : null}
    </article>
  );
}

function OrbCard({ item, styles }) {
  const paradisePower = item.orb?.paradisePower || "정보 없음";

  return (
    <article className={`${styles.equipmentCard} ${styles.orbCard}`}>
      <img className={styles.itemIcon} src={item.icon || CHARACTER_PLACEHOLDER_IMAGE} alt="" onError={replaceWithPlaceholder} />
      <div className={styles.itemBody}>
        <h4>{displayValue(item.name)}</h4>
        <p className={styles.orbPowerLine}>{paradisePower}</p>
      </div>
    </article>
  );
}

function isAbilityStoneItem(item) {
  return /어빌리티\s*스톤|스톤/.test(`${item?.type || ""} ${item?.name || ""}`);
}

function isOrbItem(item) {
  return /보주/.test(`${item?.type || ""} ${item?.name || ""}`);
}

function isAccessoryItem(item) {
  return item?.category === "accessory" && /목걸이|귀걸이|반지/.test(`${item?.type || ""} ${item?.name || ""}`);
}

function replaceWithPlaceholder(event) {
  event.currentTarget.onerror = null;
  event.currentTarget.src = CHARACTER_PLACEHOLDER_IMAGE;
}
