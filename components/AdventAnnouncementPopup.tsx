"use client";

import Image from "next/image";
import type { RefObject } from "react";
import HomeHubDialog from "@/components/HomeHubDialog";
import { ADVENT_ASSETS } from "@/lib/adventCalendar";
import { t, type Lang } from "@/lib/i18n";
import styles from "./AdventAnnouncementPopup.module.css";

const COPY: Record<Lang, { title: string; body: string }> = {
  ko: {
    title: "예수님의 탄생을 기다리는 어드벤트 캘린더가 곧 시작돼요!",
    body: "12월 1일부터 24일까지,\n매일 묵상을 마치고 하루에 하나씩 선물을 열어 보세요!",
  },
  en: {
    title: "The Advent Calendar begins soon as we await Jesus’ birth!",
    body: "From December 1 to 24,\nfinish your daily Bible Reflection and open one gift each day!",
  },
  de: {
    title: "Bald beginnt der Adventskalender in Vorfreude auf Jesu Geburt!",
    body: "Vom 1. bis 24. Dezember,\nöffne jeden Tag nach deiner Stillen Zeit ein Geschenk!",
  },
  fr: {
    title: "Le calendrier de l’Avent pour attendre la naissance de Jésus commence bientôt !",
    body: "Du 1er au 24 décembre,\ntermine ta méditation biblique et ouvre un cadeau chaque jour !",
  },
  es: {
    title: "¡Pronto empieza el calendario de Adviento para esperar el nacimiento de Jesús!",
    body: "Del 1 al 24 de diciembre,\ntermina tu meditación bíblica y abre un regalo cada día!",
  },
};

const REMINDER: Record<Lang, { title: string; body: string; action: string; later: string }> = {
  ko: {
    title: "아직 열지 않은 선물이 있어요 🎁",
    body: "아드벤트 캘린더에서 확인해 보세요!",
    action: "확인하러 가기", later: "나중에",
  },
  en: {
    title: "You still have unopened gifts 🎁",
    body: "Check them in the Advent Calendar!",
    action: "Go to calendar", later: "Later",
  },
  de: {
    title: "Du hast noch ungeöffnete Geschenke 🎁",
    body: "Schau im Adventskalender nach!",
    action: "Zum Kalender", later: "Später",
  },
  fr: {
    title: "Tu as encore des cadeaux à ouvrir 🎁",
    body: "Retrouve-les dans le calendrier de l’Avent !",
    action: "Voir le calendrier", later: "Plus tard",
  },
  es: {
    title: "Aún tienes regalos sin abrir 🎁",
    body: "¡Míralos en el calendario de Adviento!",
    action: "Ver el calendario", later: "Más tarde",
  },
};

const LAST_DAY_REMINDER: Record<Lang, { title: string; body: string }> = {
  ko: {
    title: "오늘이 마지막 날이에요 🎁",
    body: "아직 열지 않은 선물을 아드벤트 캘린더에서 확인해 보세요!",
  },
  en: {
    title: "Today is the last day! 🎁",
    body: "Check the Advent Calendar for unopened gifts!",
  },
  de: {
    title: "Heute ist der letzte Tag! 🎁",
    body: "Im Adventskalender warten noch ungeöffnete Geschenke auf dich!",
  },
  fr: {
    title: "C’est le dernier jour ! 🎁",
    body: "Il te reste des cadeaux à ouvrir dans le calendrier de l’Avent !",
  },
  es: {
    title: "¡Hoy es el último día! 🎁",
    body: "¡Mira qué regalos te quedan por abrir en el calendario de Adviento!",
  },
};

type Props = {
  open: boolean;
  lang: Lang;
  lastDay: boolean;
  onClose: () => void;
  onOpenCalendar?: () => void;
  reminderRef?: RefObject<HTMLDivElement>;
};

export default function AdventAnnouncementPopup({ open, lang, lastDay, onClose, onOpenCalendar, reminderRef }: Props) {
  const reminders = lastDay ? LAST_DAY_REMINDER : REMINDER;
  const copy = onOpenCalendar ? reminders[lang] : COPY[lang];

  return (
    <HomeHubDialog open={open} title={copy.title} closeLabel={t("close", lang)}
      onClose={onClose} compact hideTitle>
      <div className={styles.notice} lang={lang} ref={onOpenCalendar ? reminderRef : undefined}>
        <p className={styles.title} aria-hidden="true">{copy.title}</p>
        <p className={styles.body}>{copy.body}</p>
        <Image className={styles.calendar} src={`${ADVENT_ASSETS}/calendar.webp`}
          width={1296} height={1536} sizes="168px" alt="" />
        {onOpenCalendar ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button type="button" className="btn-outline" style={{ flex: "1 0 auto", width: "auto" }}
              onClick={onClose}>{REMINDER[lang].later}</button>
            <button type="button" className="btn-sage" style={{ flex: "2 0 auto", width: "auto" }}
              onClick={onOpenCalendar}>{REMINDER[lang].action}</button>
          </div>
        ) : (
          <button type="button" className="btn-sage" onClick={onClose}>{t("confirm", lang)}</button>
        )}
      </div>
    </HomeHubDialog>
  );
}
