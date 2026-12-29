import type { CoachContext } from './CoachSession';

export function practicePlan(context: CoachContext) {
  const run = context.current ?? context.previous;
  const bar = run?.difficult[0]?.measure ?? context.loop?.startMeasure ?? context.measure;
  const speed = run && run.stats.accuracy >= 90
    ? Math.min(100, run.speed + 5)
    : Math.max(50, (run?.speed ?? context.speed) - 10);
  return { bar, speed };
}

function feedback(context: CoachContext) {
  const run = context.current ?? context.previous;
  if (!run) return 'Пока нет оценённых нот. Включи «Оценку», нажми «Играть» и сыграй хотя бы один такт.';
  const { hits, misses, accuracy, maxCombo } = run.stats;
  const label = { current: 'Сейчас', loop: 'Последний круг', finished: 'Итог трека', partial: 'Последняя попытка' }[run.status];
  const result = [label + ' · ' + accuracy + '% точности. Попаданий ' + hits + ' из ' + (hits + misses)
    + ', идеально ' + run.perfect + ', максимальное комбо ×' + maxCombo + '.'];
  const weak = run.difficult[0];
  if (weak) result.push('Такт ' + weak.measure + ' требует внимания. Промахов ' + weak.misses
    + ', попаданий Good ' + weak.good + '.');
  const example = run.mistakes.slice().reverse().find(item => item.grade === 'miss') ?? run.mistakes.at(-1);
  if (example) {
    const target = example.expected.join(' / ');
    const where = example.expected.length === 1 ? ' (струна ' + example.string + ', лад ' + example.fret + ')' : '';
    if (example.grade === 'miss') {
      result.push('В такте ' + example.measure + ' ожидалось ' + target + where + '. '
        + (example.heard ? 'Рядом с атакой распознано ' + example.heard + '. Проверь аппликатуру и заглуши соседние струны.'
          : 'Атака не распознана. Проверь уровень входа и сыграй с отчётливой атакой.'));
    } else if (example.offsetMs !== undefined && Math.abs(example.offsetMs) > 120) {
      result.push('В такте ' + example.measure + ' нота ' + example.heard
        + (example.offsetMs < 0 ? ' прозвучала раньше на ' : ' опоздала на ') + Math.abs(example.offsetMs) + ' мс.');
    } else if (example.cents !== undefined) {
      result.push('В такте ' + example.measure + ' отклонение ' + example.cents + ' центов. Проверь строй и нажим на струну.');
    }
  } else if (hits) result.push('Все оценённые атаки попали в окно Perfect. Сохрани ровный штрих.');
  return result.join('\n');
}

// Explicitly labeled, deterministic fallback for practice without a connected model.
export function localAdvice(question: string, context: CoachContext) {
  const q = question.toLocaleLowerCase('ru');
  const run = context.current ?? context.previous;
  const plan = practicePlan(context);
  const drill = 'Поставь петлю на такт ' + plan.bar + ' и скорость ' + plan.speed
    + '%. Сыграй три круга под метроном с точностью от 90%, затем прибавь 5 процентных пунктов, максимум до 100%.';
  if (/рекорд|прогресс|статист|лучши/.test(q)) {
    const best = context.personalBest;
    return (best ? 'Рекорд трека — ' + best.bestScore + ' очков. Лучшая точность ' + best.bestAccuracy
      + '%, комбо ×' + best.maxCombo + '. Прохождений ' + best.playCount + '.'
      : 'Рекорда ещё нет. Сыграй весь трек с оценкой без петли.') + '\n' + feedback(context);
  }
  if (/что (я )?сыграл|ноты|распозна/.test(q) && run) {
    return 'Последние оценённые атаки\n' + run.recent.map(item =>
      'Такт ' + item.measure + ' · цель ' + item.expected.join('/') + ' · ' +
      (item.heard ? 'распознано ' + item.heard + ' (' + item.offsetMs + ' мс)' : 'атака не распознана')
      + ' · ' + item.grade.toUpperCase()).join('\n');
  }
  if (/ритм|опазд|спеш|задерж|тайминг/.test(q) && run) {
    return 'Среди попаданий Good ранних атак ' + run.early + ', поздних ' + run.late
      + '. Отметь доли ногой и сыграй сначала на одной открытой струне. Проверь задержку в тюнере, если сдвиг повторяется.\n' + drill;
  }
  if (/аппликат|зажа|лад|где играть|какую струну/.test(q) && context.target) {
    return 'Такт ' + context.measure + '. Ближайшая позиция в партии\n' +
      context.target.positions.map(note => note.note + ' · струна ' + note.string + ' · ' +
        (note.fret ? 'лад ' + note.fret : 'открытая')).join('\n');
  }
  if (/техник|как играть|разучи|план|тренир|упражнен/.test(q)) {
    return (context.tip || 'Разбери переходы между струнами в медленном темпе. Держи медиатор близко к струнам.')
      + (context.measures ? '\n' + drill : '');
  }
  if (/ошиб|разбор|разбери|точност|промах|попада|результат/.test(q)) return feedback(context);
  return 'Локальный разбор показывает ошибки, ритм, сыгранные ноты и прогресс. Для свободного диалога подключи модель в настройках наставника.\n' + feedback(context);
}
