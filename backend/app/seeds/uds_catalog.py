"""Normalized Arabic UDS domain reference catalog (strictly reference metadata, never an import batch)."""

from __future__ import annotations

import re
from dataclasses import dataclass


_ZERO_WIDTH_RE = re.compile(r"[\u200b\u200c\u200d\ufeff]")
_WHITESPACE_RE = re.compile(r"\s+")


def normalize_uds_arabic_label(raw: str, *, code: str | None = None) -> str:
    """Clean whitespace, zero-width chars, stray punctuation, and mixed voltage tokens."""
    text = _ZERO_WIDTH_RE.sub("", raw)
    text = _WHITESPACE_RE.sub(" ", text).strip()

    # Remove trailing code echo if it repeats the scheme type code at the end
    if code and text.endswith(f" {code}"):
        text = text[: -len(code)].strip()

    # Clean stray leading/trailing dots and unmatched leading ')' from RTL/LTR export
    text = text.strip(" .")
    if text.startswith(")") and text.count(")") > text.count("("):
        text = text[1:].strip()
    # Fix reversed ")text )" pattern into "(text)" or clean spacing
    text = text.replace(" )", ")").replace("( ", "(")
    if text.count(")") > text.count("("):
        text = text.replace(")", " ", 1).strip()

    # Normalize mixed Arabic/Latin voltage abbreviations seen in UDS workbook
    text = text.replace("٧M", "MV ").replace("اV", "LV ")
    text = _WHITESPACE_RE.sub(" ", text).strip()
    return text


@dataclass(frozen=True)
class UdsSchemeTypeRef:
    code: str
    raw_ar: str
    name_ar: str
    name_en: str
    standard_days: int
    is_temporary_template: bool = True
    is_sequence_only: bool = False
    catalog_notes: str | None = None


@dataclass(frozen=True)
class UdsActionCodeRef:
    code: str
    raw_ar: str
    name_ar: str
    declared_in_master_table: bool = True
    notes: str | None = None


# Top-left master table (rows 2-22) from 09-09-2026 UDS workbook
UDS_MASTER_SCHEME_TYPES: list[UdsSchemeTypeRef] = [
    UdsSchemeTypeRef("901", "اضافة عداد طاقة شمسية 901", normalize_uds_arabic_label("اضافة عداد طاقة شمسية 901", code="901"), "Temporary Template 901 - Solar Meter Addition", 10, True, False, "Q1 pending business sign-off (dummy standard_days=10)"),
    UdsSchemeTypeRef("810", "تنفيذ اعمال على حساب المشترك 810", normalize_uds_arabic_label("تنفيذ اعمال على حساب المشترك 810", code="810"), "UDS Type 810 - Subscriber-Funded Works", 30, True, False, "Q1 pending business sign-off (placeholder standard_days=30)"),
    UdsSchemeTypeRef("804", "ايصال سريع ٧Mتركيب محطة ش ارضية 804", normalize_uds_arabic_label("ايصال سريع ٧Mتركيب محطة ش ارضية 804", code="804"), "UDS Type 804 - Fast Connection MV Underground Station", 30, True, False, "Normalized ٧M->MV; Q1 pending business sign-off"),
    UdsSchemeTypeRef("803", "ايصال سريع اVتمديد شبكة هوائية 803", normalize_uds_arabic_label("ايصال سريع اVتمديد شبكة هوائية 803", code="803"), "UDS Type 803 - Fast Connection LV Overhead Network", 30, True, False, "Top-left master only (no sequence block in workbook); normalized اV->LV; Q1 pending"),
    UdsSchemeTypeRef("802", "ايصال سريع VL تمديد شبكة أرضية 802", normalize_uds_arabic_label("ايصال سريع VL تمديد شبكة أرضية 802", code="802"), "Temporary Template 802 - Civil / LV Underground Fast Connection", 30, True, False, "Q1 pending business sign-off (dummy standard_days=30)"),
    UdsSchemeTypeRef("801", "تركيب عداد ايصال سريع 801", normalize_uds_arabic_label("تركيب عداد ايصال سريع 801", code="801"), "Temporary Template 801 - Fast Connection Meter Installation", 25, True, False, "Q1 pending business sign-off (dummy standard_days=25)"),
    UdsSchemeTypeRef("480", ")تسليم مفتاح )تمويل خارجي 480", normalize_uds_arabic_label(")تسليم مفتاح )تمويل خارجي 480", code="480"), "UDS Type 480 - Turnkey (External Financing)", 30, True, False, "Trimmed stray ')'; Q1 pending business sign-off"),
    UdsSchemeTypeRef("461", ".استبدال عدادات ميكانيكية الى الكترونية 461", normalize_uds_arabic_label(".استبدال عدادات ميكانيكية الى الكترونية 461", code="461"), "UDS Type 461 - Mechanical to Electronic Meter Replacement", 30, True, False, "Top-left master only (no sequence block); trimmed leading '.'; Q1 pending"),
    UdsSchemeTypeRef("450", "مشاريع ربط محطات التحويل 450", normalize_uds_arabic_label("مشاريع ربط محطات التحويل 450", code="450"), "UDS Type 450 - Substation Interconnection Projects", 30, True, False, "Q1 pending business sign-off"),
    UdsSchemeTypeRef("444", "تحويل الشبكة من هوائي الى أرضي 444", normalize_uds_arabic_label("تحويل الشبكة من هوائي الى أرضي 444", code="444"), "UDS Type 444 - Overhead to Underground Network Conversion", 30, True, False, "Q1 pending business sign-off"),
    UdsSchemeTypeRef("441", "تعزيز شبكة أرضية ومحطات 441", normalize_uds_arabic_label("تعزيز شبكة أرضية ومحطات 441", code="441"), "UDS Type 441 - Underground Network & Station Reinforcement", 30, True, False, "Q1 pending business sign-off"),
    UdsSchemeTypeRef("440", ".الرفع المساحى 440", normalize_uds_arabic_label(".الرفع المساحى 440", code="440"), "Temporary Template 440 - Survey Only", 5, True, False, "Top-left master only (no sequence block); trimmed leading '.'; Q1 pending (dummy standard_days=5)"),
    UdsSchemeTypeRef("432", "أتمتة الشبكة 432", normalize_uds_arabic_label("أتمتة الشبكة 432", code="432"), "UDS Type 432 - Network Automation", 30, True, False, "Top-left master only (no sequence block); Q1 pending"),
    UdsSchemeTypeRef("431", "تغيير الجهد 431", normalize_uds_arabic_label("تغيير الجهد 431", code="431"), "UDS Type 431 - Voltage Conversion", 30, True, False, "Top-left master only (no sequence block); Q1 pending"),
    UdsSchemeTypeRef("430", "مخططات منح وزارة البلدية 430", normalize_uds_arabic_label("مخططات منح وزارة البلدية 430", code="430"), "UDS Type 430 - Municipality Grant Plans", 30, True, False, "Q1 pending business sign-off"),
    UdsSchemeTypeRef("410", ".انشاء محطة/محول لمشترك/مشتركين 410", normalize_uds_arabic_label(".انشاء محطة/محول لمشترك/مشتركين 410", code="410"), "UDS Type 410 - Station/Transformer for Subscriber(s)", 30, True, False, "Trimmed leading '.'; Q1 pending"),
    UdsSchemeTypeRef("409", "ازالة نقل شبكة على المشترك 409", normalize_uds_arabic_label("ازالة نقل شبكة على المشترك 409", code="409"), "UDS Type 409 - Network Removal/Relocation (Subscriber)", 30, True, False, "Q1 pending business sign-off"),
    UdsSchemeTypeRef("404", "VMتوصيل عداد بمحطة شبكة أرضية 404", normalize_uds_arabic_label("VMتوصيل عداد بمحطة شبكة أرضية 404", code="404"), "UDS Type 404 - Meter Connection via MV Underground Station", 30, True, False, "Q1 pending business sign-off"),
    UdsSchemeTypeRef("403", "VL توصيل عداد شبكة هوائية 403", normalize_uds_arabic_label("VL توصيل عداد شبكة هوائية 403", code="403"), "UDS Type 403 - Overhead Network Meter Connection", 30, True, False, "Top-left master only (no sequence block); Q1 pending"),
    UdsSchemeTypeRef("402", "توصيل عداد بحفرية شبكة ارضيه 402", normalize_uds_arabic_label("توصيل عداد بحفرية شبكة ارضيه 402", code="402"), "UDS Type 402 - Underground Trench Meter Connection", 30, True, False, "Q1 pending business sign-off"),
    UdsSchemeTypeRef("401", ")توصيل عداد بدون حفرية ) أرضي/هوائي 401", normalize_uds_arabic_label(")توصيل عداد بدون حفرية ) أرضي/هوائي 401", code="401"), "UDS Type 401 - Non-Trench Meter Connection (UG/OH)", 30, True, False, "Trimmed stray ')'; Q1 pending business sign-off"),
]

# Sequence-only scheme type codes found in rows 59-504, absent from top-left master table
UDS_SEQUENCE_ONLY_SCHEME_TYPES: list[UdsSchemeTypeRef] = [
    UdsSchemeTypeRef("405", "405", "رمز تسلسلي 405", "UDS Sequence-Only Type 405", 30, True, True, "Sequence-only code (rows 120-141); row 119 had shifted header cell (None in col A) before 405 block; Q1 pending"),
    UdsSchemeTypeRef("442", "442", "رمز تسلسلي 442", "UDS Sequence-Only Type 442", 30, True, True, "Sequence-only code (rows 247-266); absent from top-left master table; Q1 pending"),
    UdsSchemeTypeRef("460", "460", "رمز تسلسلي 460", "UDS Sequence-Only Type 460", 30, True, True, "Sequence-only code (rows 269-287); absent from top-left master table; Q1 pending"),
    UdsSchemeTypeRef("360", "360", "رمز تسلسلي 360", "UDS Sequence-Only Type 360", 30, True, True, "Sequence-only code (rows 422-440); absent from top-left master table; Q1 pending"),
    UdsSchemeTypeRef("341", "341", "رمز تسلسلي 341", "UDS Sequence-Only Type 341", 30, True, True, "Sequence-only code (rows 443-462); absent from top-left master table; Q1 pending"),
    UdsSchemeTypeRef("342", "342", "رمز تسلسلي 342", "UDS Sequence-Only Type 342", 30, True, True, "Sequence-only code (rows 465-483); absent from top-left master table; Q1 pending"),
    UdsSchemeTypeRef("334", "334", "رمز تسلسلي 334", "UDS Sequence-Only Type 334", 30, True, True, "Sequence-only code (rows 486-504); absent from top-left master table; Q1 pending"),
]

# Top-right action codes (rows 2-31) + undeclared sequence action codes (101, 156)
UDS_ACTION_CODES: list[UdsActionCodeRef] = [
    UdsActionCodeRef("101", "وصول أمر العمل", normalize_uds_arabic_label("وصول أمر العمل"), False, "Used in sequence blocks; undeclared in top-right master action table"),
    UdsActionCodeRef("127", "ايقاف نهائي لامر العمل                  ", normalize_uds_arabic_label("ايقاف نهائي لامر العمل                  ")),
    UdsActionCodeRef("137", "ايقاف مؤقت لامر العمل                    ", normalize_uds_arabic_label("ايقاف مؤقت لامر العمل                    ")),
    UdsActionCodeRef("154", "تسليم أمر عمل للمقاول                   ", normalize_uds_arabic_label("تسليم أمر عمل للمقاول                   ")),
    UdsActionCodeRef("155", "استلام أمرعمل من مقاول                   ", normalize_uds_arabic_label("استلام أمرعمل من مقاول                   ")),
    UdsActionCodeRef("156", "اصدار شهادة الانجاز", normalize_uds_arabic_label("اصدار شهادة الانجاز"), False, "Used in sequence blocks; undeclared in top-right master action table"),
    UdsActionCodeRef("157", "الغاء شهادة الانجاز                      ", normalize_uds_arabic_label("الغاء شهادة الانجاز                      ")),
    UdsActionCodeRef("159", "تغيير وتسليم مقاول اخر                  ", normalize_uds_arabic_label("تغيير وتسليم مقاول اخر                  ")),
    UdsActionCodeRef("160", "أشعارالمستودع بصرف المواد               ", normalize_uds_arabic_label("أشعارالمستودع بصرف المواد               ")),
    UdsActionCodeRef("161", "صرف المواد                              ", normalize_uds_arabic_label("صرف المواد                              ")),
    UdsActionCodeRef("162", "ارجاع المواد للمستودع                   ", normalize_uds_arabic_label("ارجاع المواد للمستودع                   ")),
    UdsActionCodeRef("163", "تصحيح صرف                               ", normalize_uds_arabic_label("تصحيح صرف                               ")),
    UdsActionCodeRef("165", "انشاء أمر ارجاع مواد للمستودع           ", normalize_uds_arabic_label("انشاء أمر ارجاع مواد للمستودع           ")),
    UdsActionCodeRef("166", "ارجاع تالف                              ", normalize_uds_arabic_label("ارجاع تالف                              ")),
    UdsActionCodeRef("170", "قبول المقاول لبيانات الشهادة            ", normalize_uds_arabic_label("قبول المقاول لبيانات الشهادة            ")),
    UdsActionCodeRef("171", "رفض\u200bالمقاول لبيانات الشهادة             ", normalize_uds_arabic_label("رفض\u200bالمقاول لبيانات الشهادة             ")),
    UdsActionCodeRef("180", "التقديم على تصريح الحفر                 ", normalize_uds_arabic_label("التقديم على تصريح الحفر                 ")),
    UdsActionCodeRef("190", "انتهاءتركيبات وايصال كهرباء لقاطع عداد  ", normalize_uds_arabic_label("انتهاءتركيبات وايصال كهرباء لقاطع عداد  ")),
    UdsActionCodeRef("200", "ادخال بيانات العدادات                   ", normalize_uds_arabic_label("ادخال بيانات العدادات                   ")),
    UdsActionCodeRef("201", "اصدار تصريح الحفر                       ", normalize_uds_arabic_label("اصدار تصريح الحفر                       ")),
    UdsActionCodeRef("203", "الا نتهاء من تنفيذالشبكة الكهربائية      ", normalize_uds_arabic_label("الا نتهاء من تنفيذالشبكة الكهربائية      ")),
    UdsActionCodeRef("204", "الانتهاء من تركيب العدادات               ", normalize_uds_arabic_label("الانتهاء من تركيب العدادات               ")),
    UdsActionCodeRef("205", "الانتهاء من تركيب المحطة/ المحول         ", normalize_uds_arabic_label("الانتهاء من تركيب المحطة/ المحول         ")),
    UdsActionCodeRef("206", "الانتهاء من تشغيل المعدات                ", normalize_uds_arabic_label("الانتهاء من تشغيل المعدات                ")),
    UdsActionCodeRef("207", "طلب فحص\u200bمعدات                           ", normalize_uds_arabic_label("طلب فحص\u200bمعدات                           ")),
    UdsActionCodeRef("209", "اعتماد شهادة الانجاز                     ", normalize_uds_arabic_label("اعتماد شهادة الانجاز                     ")),
    UdsActionCodeRef("211", "فحص\u200bالمعدات بالموقع                     ", normalize_uds_arabic_label("فحص\u200bالمعدات بالموقع                     ")),
    UdsActionCodeRef("217", "الانتهاء من أعمال المسح                  ", normalize_uds_arabic_label("الانتهاء من أعمال المسح                  ")),
    UdsActionCodeRef("224", "عزل الا سقف                              ", normalize_uds_arabic_label("عزل الا سقف                              ")),
    UdsActionCodeRef("225", "عزل النوافذ                             ", normalize_uds_arabic_label("عزل النوافذ                             ")),
    UdsActionCodeRef("230", "تأكيدالمقاول لشهادةالانجاز              ", normalize_uds_arabic_label("تأكيدالمقاول لشهادةالانجاز              ")),
    UdsActionCodeRef("300", "انتهاء العمل                            ", normalize_uds_arabic_label("انتهاء العمل                            ")),
]

UDS_CATALOG_ANOMALIES: dict[str, object] = {
    "source_workbook": "09-09-2026رموز اوامر العمل بنظام التوزيع الموحد.xlsx",
    "shifted_405_header_note": "Row 119 has None in col A (shifted header/blank row) immediately preceding block 405 at row 120.",
    "undeclared_action_codes": ["101", "156"],
    "sequence_only_scheme_types": ["405", "442", "460", "360", "341", "342", "334"],
    "master_only_scheme_types_without_sequences": ["803", "461", "440", "432", "431", "403"],
    "pending_business_sign_off": ["Q1_stage_templates_and_standard_days", "Q4_uds_excel_column_mapping"],
}
