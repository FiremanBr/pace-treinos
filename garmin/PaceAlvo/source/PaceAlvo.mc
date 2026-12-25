import Toybox.Activity;
import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;
import Toybox.UserProfile;
import Toybox.Math;

// Pace Alvo: campo de dados que lê a etapa atual do treino estruturado e
// mostra em destaque o que importa nela: o pace (etapas com alvo de ritmo) ou a
// FC (etapas com alvo de frequência cardíaca), a faixa mínima–máxima do alvo e
// quanto falta para terminar a etapa.
class PaceAlvoApp extends Application.AppBase {
    function initialize() {
        AppBase.initialize();
    }

    function getInitialView() {
        return [new PaceAlvoView()];
    }
}

class PaceAlvoView extends WatchUi.DataField {
    // tipo do alvo da etapa
    const LIVRE = 0;   // sem treino estruturado
    const PACE = 1;
    const FC = 2;
    const SEM_ALVO = 3; // etapa sem alvo: mostra o pace

    var mTipo as Number = 0;
    var mLow = null;      // pace: s/km mais rápido | FC: bpm mínimo
    var mHigh = null;     // pace: s/km mais lento | FC: bpm máximo
    var mZona = null;     // FC por zona (1–5), quando o alvo vem assim
    var mRotulo as String = "PACE";
    var mDiag as String = "";  // alvo que não consegui interpretar (para diagnóstico)
    var mDurTipo as Number = -1;
    var mDurVal = null;

    var mDist as Float = 0.0;     // m
    var mTempo as Number = 0;     // ms
    var mIniDist as Float = 0.0;
    var mIniTempo as Number = 0;
    var mVels as Array = [];

    var mValor = null;    // pace (s/km) ou FC (bpm) atual
    var mMedia = null;    // pace médio da etapa (s/km)
    var mResta as String = "";
    var mFc = null;       // FC atual (bpm)
    var mMediaGeral = null; // pace médio de toda a corrida (s/km)
    var mPaceAtual = null; // pace atual (s/km), mostrado embaixo quando o alvo é FC

    // contador de tiros: o total vem do texto da etapa ("4 tiros", posto pelo Pace, ou "2/4"); o número atual é contagem própria
    var mTiro as Number = 0;       // tiro atual (ou o último feito)
    var mTiros = null;             // total de tiros, quando o texto da etapa informa
    var mPorTexto as Boolean = false; // o texto da etapa diz quais são os tiros
    var mNoTiro as Boolean = false;
    var mContador as String = "";  // "TIRO 2/4", "PRÓX 3/4" ou vazio

    var mZonasFc = null;  // limites das zonas de FC de corrida do relógio

    // fontes próprias dos números de baixo (sem folga em cima e embaixo, por isso cabem maiores)
    var mFontePace = null; // número principal
    var mFonteDist = null;
    var mFonteFc = null;
    var mFonteMed = null;  // pace médio
    var mFontePe = null;   // total da etapa e contador de tiros

    function initialize() {
        DataField.initialize();
        carregarFontes();
        try {
            mZonasFc = UserProfile.getHeartRateZones(UserProfile.HR_ZONE_SPORT_RUNNING);
        } catch (e) {
            mZonasFc = null;
        }
    }

    function carregarFontes() as Void {
        mFontePace = WatchUi.loadResource(Rez.Fonts.NumPace);
        mFonteDist = WatchUi.loadResource(Rez.Fonts.NumDist);
        mFonteFc = WatchUi.loadResource(Rez.Fonts.NumFc);
        mFonteMed = WatchUi.loadResource(Rez.Fonts.NumMed);
        mFontePe = WatchUi.loadResource(Rez.Fonts.NumPe);
    }

    // ---------- eventos ----------
    function onWorkoutStarted() as Void { zerarTiros(); marcarInicio(); }
    function onWorkoutStepComplete() as Void { marcarInicio(); }
    function onTimerReset() as Void {
        mIniDist = 0.0;
        mIniTempo = 0;
        mVels = [];
        zerarTiros();
    }

    function zerarTiros() as Void {
        mTiro = 0;
        mTiros = null;
        mPorTexto = false;
        mNoTiro = false;
        mContador = "";
    }

    function marcarInicio() as Void {
        mIniDist = mDist;
        mIniTempo = mTempo;
        mVels = [];
    }

    // ---------- leitura da etapa ----------
    function lerEtapa() as Void {
        mTipo = LIVRE;
        mLow = null;
        mHigh = null;
        mZona = null;
        mDurTipo = -1;
        mDurVal = null;
        mRotulo = "PACE";
        mDiag = "";
        if (!(Activity has :getCurrentWorkoutStep)) {
            return;
        }
        var si = Activity.getCurrentWorkoutStep();
        if (si == null) {
            return;
        }
        var intens = si.intensity;
        var st = si.step;
        if (st == null) {
            mTipo = SEM_ALVO;
            mRotulo = rotuloEtapa(intens);
            return;
        }
        if (st has :activeStep) {
            var descanso = (intens == Activity.WORKOUT_INTENSITY_REST || intens == Activity.WORKOUT_INTENSITY_RECOVERY);
            st = descanso ? st.restStep : st.activeStep;
            if (st == null) {
                mTipo = SEM_ALVO;
                mRotulo = rotuloEtapa(intens);
                return;
            }
        }
        mRotulo = rotuloEtapa(intens);
        mDurTipo = st.durationType;
        mDurVal = st.durationValue;
        var tt = st.targetType;
        var lo = st.targetValueLow;
        var hi = st.targetValueHigh;
        if (tt == Activity.WORKOUT_STEP_TARGET_SPEED || tt == Activity.WORKOUT_STEP_TARGET_SPEED_LAP) {
            var a = paceDe(lo);
            var b = paceDe(hi);
            if (a == null && b != null) { a = b; }
            if (b == null && a != null) { b = a; }
            if (a != null && b != null) {
                mLow = a < b ? a : b;
                mHigh = a < b ? b : a;
                mTipo = PACE;
                return;
            }
        } else if (tt == Activity.WORKOUT_STEP_TARGET_HEART_RATE || tt == Activity.WORKOUT_STEP_TARGET_HEART_RATE_LAP) {
            var l = bpm(lo);
            var h = bpm(hi);
            mTipo = FC;
            if (l == null && h == null && lo != null && lo.toNumber() >= 1 && lo.toNumber() <= 5) {
                mZona = lo.toNumber();
            } else {
                mLow = l;
                mHigh = h;
            }
            return;
        }
        mTipo = SEM_ALVO;
        mDiag = "alvo t" + (tt != null ? tt.toString() : "-") + " " + (lo != null ? lo.toString() : "-") + " " + (hi != null ? hi.toString() : "-");
    }

    // Converte o valor do alvo de velocidade em pace (s/km), aceitando as unidades
    // que os relógios usam: m/s, mm/s (como no arquivo FIT), km/h ou o próprio pace em s/km.
    function paceDe(v) {
        if (v == null) {
            return null;
        }
        var f = v.toFloat();
        if (f <= 0) {
            return null;
        }
        if (f >= 1.0 && f <= 7.5) {         // m/s
            return 1000.0 / f;
        }
        if (f >= 1000.0 && f <= 7500.0) {   // mm/s
            return 1000000.0 / f;
        }
        if (f >= 150.0 && f <= 900.0) {     // já é pace em s/km
            return f;
        }
        if (f > 7.5 && f <= 27.0) {         // km/h
            return 3600.0 / f;
        }
        return null;
    }

    // FC em bpm; no arquivo FIT os valores em bpm vêm somados de 100
    function bpm(v) {
        if (v == null) {
            return null;
        }
        var n = v.toNumber();
        if (n > 220) {
            n = n - 100;
        }
        return (n >= 40 && n <= 220) ? n : null;
    }

    function rotuloEtapa(intens) as String {
        if (intens == Activity.WORKOUT_INTENSITY_WARMUP) {
            return "AQUECIMENTO";
        } else if (intens == Activity.WORKOUT_INTENSITY_COOLDOWN) {
            return "DESAQUECER";
        } else if (intens == Activity.WORKOUT_INTENSITY_REST || intens == Activity.WORKOUT_INTENSITY_RECOVERY) {
            return "RECUPERAÇÃO";
        }
        return "PACE";
    }

    // ---------- contador de tiros ----------
    // procura "k/N" no texto da etapa; devolve [k, N] ou null ("4:29/km" não conta)
    function lerContagem(txt) {
        if (txt == null) {
            return null;
        }
        var cs = txt.toString().toCharArray();
        for (var i = 1; i < cs.size() - 1; i++) {
            if (cs[i] != '/') {
                continue;
            }
            var a = i;
            while (a > 0 && ehDigito(cs[a - 1])) { a--; }
            var b = i;
            while (b < cs.size() - 1 && ehDigito(cs[b + 1])) { b++; }
            if (a < i && b > i && i - a <= 2 && b - i <= 2) {
                var k = 0;
                for (var j = a; j < i; j++) { k = k * 10 + cs[j].toNumber() - 48; }
                var n = 0;
                for (var j = i + 1; j <= b; j++) { n = n * 10 + cs[j].toNumber() - 48; }
                if (n >= 2 && k >= 1 && k <= n) {
                    return [k, n];
                }
            }
        }
        return null;
    }

    // número seguido de uma palavra ou sinal: "4 tiros" -> 4; "3x1000", "3 × 1 km" -> 3
    function lerNumeroAntes(txt, sinais as Array) {
        if (txt == null) {
            return null;
        }
        var t = txt.toString().toLower();
        for (var s = 0; s < sinais.size(); s++) {
            var i = t.find(sinais[s]);
            if (i == null) {
                continue;
            }
            var cs = t.substring(0, i).toCharArray();
            var f = cs.size();
            while (f > 0 && cs[f - 1] == ' ') { f--; }
            var a = f;
            while (a > 0 && ehDigito(cs[a - 1])) { a--; }
            if (a < f && f - a <= 2) {
                var n = 0;
                for (var j = a; j < f; j++) { n = n * 10 + cs[j].toNumber() - 48; }
                if (n >= 2) {
                    return n;
                }
            }
        }
        return null;
    }

    // total escrito na etapa: "2/4" ou "4 tiros"
    function totalDoTexto(txt) {
        var c = lerContagem(txt);
        return c != null ? c[1] : lerNumeroAntes(txt, ["tiro"]);
    }

    // total de treinos de outros apps: "3x1000" no texto ou repetições da etapa intervalada do relógio
    function totalDeOutros(si) {
        var n = lerNumeroAntes(si.notes, ["x", "×"]);
        if (n == null) {
            n = lerNumeroAntes(si.name, ["x", "×"]);
        }
        if (n == null && si.step != null && si.step has :repetitionNumber && si.step.repetitionNumber != null) {
            var q = si.step.repetitionNumber.toNumber();
            if (q >= 2 && q <= 50) {
                n = q;
            }
        }
        return n;
    }

    function ehDigito(c) as Boolean {
        var n = c.toNumber();
        return n >= 48 && n <= 57;
    }

    function ehDescanso(i) as Boolean {
        return i == Activity.WORKOUT_INTENSITY_REST || i == Activity.WORKOUT_INTENSITY_RECOVERY;
    }

    function ehForte(i) as Boolean {
        return i == Activity.WORKOUT_INTENSITY_ACTIVE || i == Activity.WORKOUT_INTENSITY_INTERVAL;
    }

    function contarTiros() as Void {
        mContador = "";
        if (!(Activity has :getCurrentWorkoutStep)) {
            return;
        }
        var si = Activity.getCurrentWorkoutStep();
        if (si == null) {
            zerarTiros();
            return;
        }
        var prox = Activity.getNextWorkoutStep();
        var c = lerContagem(si.notes);
        if (c == null) {
            c = lerContagem(si.name);
        }
        var n = totalDoTexto(si.notes);
        if (n == null) {
            n = totalDoTexto(si.name);
        }
        // sem o texto: etapa forte seguida de recuperação (ou a última, antes do desaquecimento) também é tiro
        var tiro = !ehDescanso(si.intensity) && (n != null
            || (!mPorTexto && ehForte(si.intensity) && prox != null && (ehDescanso(prox.intensity)
                || (mTiro > 0 && prox.intensity == Activity.WORKOUT_INTENSITY_COOLDOWN))));
        if (tiro) {
            if (!mNoTiro) {
                mTiro += 1;   // começou um tiro novo
            }
            if (n != null) {
                mPorTexto = true;
                mTiros = n;
            } else if (mTiros == null && mTiro == 1) {
                mTiros = totalDeOutros(si);
            }
            if (c != null && c[0] > mTiro) { mTiro = c[0]; }
            if (mTiros != null && mTiro > mTiros) { mTiro = mTiros; }
            mContador = "TIRO " + textoTiro(mTiro);
        } else if (mTiro > 0 && si.intensity != Activity.WORKOUT_INTENSITY_COOLDOWN
            && (mTiros != null ? mTiro < mTiros : (ehDescanso(si.intensity) && prox != null && ehForte(prox.intensity)))) {
            mContador = "PRÓX " + textoTiro(mTiro + 1);
        }
        mNoTiro = tiro;
    }

    function textoTiro(k) as String {
        return k.format("%d") + (mTiros != null ? "/" + mTiros.format("%d") : "");
    }

    // ---------- cálculo (1x por segundo) ----------
    function compute(info as Activity.Info) as Void {
        mDist = info.elapsedDistance != null ? info.elapsedDistance.toFloat() : 0.0;
        mTempo = info.timerTime != null ? info.timerTime : 0;
        if (mIniDist > mDist) {
            mIniDist = 0.0;
            mIniTempo = 0;
        }

        // pace atual suavizado (média dos últimos 5 s)
        var v = info.currentSpeed;
        if (v != null) {
            mVels.add(v.toFloat());
            if (mVels.size() > 5) {
                mVels = mVels.slice(1, null);
            }
        }
        var soma = 0.0;
        for (var i = 0; i < mVels.size(); i++) {
            soma += mVels[i];
        }
        var vm = mVels.size() > 0 ? soma / mVels.size() : 0.0;

        lerEtapa();
        try {
            contarTiros();
        } catch (e) {
            mContador = "";   // o contador nunca pode derrubar o visor
        }

        mFc = info.currentHeartRate;
        var av = info.averageSpeed;
        mMediaGeral = (av != null && av > 0.5) ? 1000.0 / av : null;
        mPaceAtual = vm > 0.5 ? 1000.0 / vm : null;
        mValor = mTipo == FC ? mFc : mPaceAtual;

        var dd = mDist - mIniDist;
        var ts = (mTempo - mIniTempo) / 1000.0;
        mMedia = (dd > 30.0 && ts > 0) ? ts / dd * 1000.0 : null;

        if (mTipo == LIVRE) {
            mResta = fmtDist(mDist);
        } else if (mDurTipo == Activity.WORKOUT_STEP_DURATION_DISTANCE && mDurVal != null) {
            var r = mDurVal.toFloat() - dd;
            mResta = "faltam " + fmtDist(r < 0 ? 0.0 : r);
        } else if (mDurTipo == Activity.WORKOUT_STEP_DURATION_TIME && mDurVal != null) {
            var rt = mDurVal.toFloat() - ts;
            mResta = "faltam " + fmtTempo(rt < 0 ? 0 : rt);
        } else {
            mResta = fmtDist(dd);
        }
    }

    // ---------- formatação ----------
    function fmtPace(s) as String {
        if (s == null || s > 1200) {
            return "--:--";
        }
        var n = (s + 0.5).toNumber();
        return (n / 60).format("%d") + ":" + (n % 60).format("%02d");
    }

    function fmtTempo(s) as String {
        var n = (s + 0.5).toNumber();
        return (n / 60).format("%d") + ":" + (n % 60).format("%02d");
    }

    function fmtDist(m) as String {
        if (m < 1000) {
            return (m + 0.5).toNumber().format("%d") + " m";
        }
        return (m / 1000.0).format("%.2f") + " km";
    }

    // total da etapa, curto: 2 km, 1.6 km, 400 m
    function fmtTotal(m) as String {
        var t = fmtDist(m);
        var i = t.find(" km");
        if (i == null) {
            return t;
        }
        var n = t.substring(0, i);
        while (n.substring(n.length() - 1, n.length()).equals("0")) {
            n = n.substring(0, n.length() - 1);
        }
        if (n.substring(n.length() - 1, n.length()).equals(".")) {
            n = n.substring(0, n.length() - 1);
        }
        return n + " km";
    }

    // tempo total da etapa com a unidade: 3 min, 1:30 min, 20 s
    function fmtTempoTotal(s) as String {
        var n = (s + 0.5).toNumber();
        if (n < 60) {
            return n.format("%d") + " s";
        }
        return (n % 60 == 0 ? (n / 60).format("%d") : fmtTempo(s)) + " min";
    }

    function faixa() as String {
        if (mTipo == PACE && mLow != null) {
            return fmtPace(mLow) + "–" + fmtPace(mHigh);
        }
        if (mTipo == FC) {
            if (mZona != null) {
                return "zona " + mZona.format("%d");
            }
            if (mLow != null && mHigh != null) {
                return mLow.format("%d") + "–" + mHigh.format("%d");
            }
            if (mHigh != null) {
                return "até " + mHigh.format("%d");
            }
            if (mLow != null) {
                return "acima de " + mLow.format("%d");
            }
        }
        return "";
    }

    // -1 abaixo do alvo, 0 no alvo, 1 acima (pace: mais rápido = acima)
    function situacao() {
        if (mValor == null) {
            return null;
        }
        if (mTipo == PACE && mLow != null) {
            if (mValor < mLow - 3) {
                return 1;
            }
            if (mValor > mHigh + 3) {
                return -1;
            }
            return 0;
        }
        if (mTipo == FC && mZona == null) {
            if (mHigh != null && mValor > mHigh) {
                return 1;
            }
            if (mLow != null && mValor < mLow) {
                return -1;
            }
            return (mLow != null || mHigh != null) ? 0 : null;
        }
        return null;
    }

    // ---------- desenho ----------
    // zona de FC (1–5) pelas zonas de corrida do relógio
    function zonaFc(fc) {
        if (fc == null || mZonasFc == null || mZonasFc.size() < 6) {
            return null;
        }
        for (var z = 1; z <= 4; z++) {
            if (fc <= mZonasFc[z]) {
                return z;
            }
        }
        return 5;
    }

    function corZona(z, escuro) {
        if (z == null) {
            return escuro ? Graphics.COLOR_WHITE : Graphics.COLOR_BLACK;
        }
        if (z <= 1) {
            return escuro ? Graphics.COLOR_LT_GRAY : Graphics.COLOR_DK_GRAY;
        } else if (z == 2) {
            return escuro ? Graphics.COLOR_BLUE : Graphics.COLOR_DK_BLUE;
        } else if (z == 3) {
            return escuro ? Graphics.COLOR_GREEN : Graphics.COLOR_DK_GREEN;
        } else if (z == 4) {
            return Graphics.COLOR_ORANGE;
        }
        return Graphics.COLOR_RED;
    }

    // limites da meia-lua: [esquerda, direita] (pace: rápido→lento; FC: baixa→alta)
    function limitesArco() {
        if (mTipo == PACE && mLow != null) {
            // como no Garmin: lento à esquerda, rápido à direita
            return [mHigh, mLow];
        }
        if (mTipo == FC && mZona == null && (mLow != null || mHigh != null)) {
            var a = mLow != null ? mLow : mHigh - 20;
            var b = mHigh != null ? mHigh : mLow + 20;
            return [a, b];
        }
        return null;
    }

    function rotuloLimite(v) as String {
        return mTipo == PACE ? fmtPace(v) : v.format("%d");
    }

    // número de baixo na maior fonte que cabe na metade do visor
    function numeroGrande(dc as Graphics.Dc, x, y, txt as String, fonte, largMax) as Void {
        var opcoes = [fonte, mFonteDist, Graphics.FONT_NUMBER_MILD, Graphics.FONT_LARGE];
        var f = Graphics.FONT_LARGE;
        for (var i = 0; i < opcoes.size(); i++) {
            if (dc.getTextWidthInPixels(txt, opcoes[i]) <= largMax) {
                f = opcoes[i];
                break;
            }
        }
        dc.drawText(x, y, f, txt, Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }

    // "rótulo NÚMERO unidade" centrado em x: textos pequenos e número grande na mesma linha de base
    function largRotulado(dc as Graphics.Dc, rot as String, num as String, uni as String, fonte) as Number {
        return dc.getTextWidthInPixels(num, fonte)
            + (rot.equals("") ? 0 : dc.getTextWidthInPixels(rot, Graphics.FONT_XTINY) + 4)
            + (uni.equals("") ? 0 : dc.getTextWidthInPixels(uni, Graphics.FONT_XTINY) + 3);
    }

    function rotulado(dc as Graphics.Dc, x, y, rot as String, num as String, uni as String, fonte) as Void {
        var esq = Graphics.TEXT_JUSTIFY_LEFT;
        var px = x - largRotulado(dc, rot, num, uni, fonte) / 2;
        var topo = y - dc.getFontHeight(fonte) / 2;
        var yPeq = topo + Graphics.getFontAscent(fonte) - Graphics.getFontAscent(Graphics.FONT_XTINY);
        if (!rot.equals("")) {
            dc.drawText(px, yPeq, Graphics.FONT_XTINY, rot, esq);
            px += dc.getTextWidthInPixels(rot, Graphics.FONT_XTINY) + 4;
        }
        dc.drawText(px, topo, fonte, num, esq);
        if (!uni.equals("")) {
            dc.drawText(px + dc.getTextWidthInPixels(num, fonte) + 3, yPeq, Graphics.FONT_XTINY, uni, esq);
        }
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        var bg = getBackgroundColor();
        var escuro = (bg == Graphics.COLOR_BLACK);
        var fg = escuro ? Graphics.COLOR_WHITE : Graphics.COLOR_BLACK;
        dc.setColor(fg, bg);
        dc.clear();

        var w = dc.getWidth();
        var h = dc.getHeight();
        var cx = w / 2;
        var cent = Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER;

        var verde = escuro ? Graphics.COLOR_GREEN : Graphics.COLOR_DK_GREEN;
        var azul = escuro ? Graphics.COLOR_BLUE : Graphics.COLOR_DK_BLUE;
        var cor = fg;
        var sit = situacao();
        if (sit != null) {
            cor = sit == 0 ? verde : (sit > 0 ? Graphics.COLOR_RED : azul);
        }
        var valor = mTipo == FC ? (mValor != null ? mValor.format("%d") : "--") : fmtPace(mValor);

        if (h < 180) {
            // campo pequeno: só o número principal e o alvo
            dc.setColor(cor, Graphics.COLOR_TRANSPARENT);
            dc.drawText(cx, h * 0.40, h >= 100 ? Graphics.FONT_NUMBER_MEDIUM : Graphics.FONT_NUMBER_MILD, valor, cent);
            if (h >= 100) {
                var fx = faixa();
                dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
                dc.drawText(cx, h * 0.80, Graphics.FONT_SMALL, fx.equals("") ? mResta : fx, cent);
            }
            return;
        }

        // ---- meia-lua do alvo: 3 faixas (fora | alvo | fora) ----
        var r = (w < h ? w : h) / 2 - 7;
        var cy = h / 2;
        var lim = limitesArco();
        var cinza = escuro ? Graphics.COLOR_DK_GRAY : Graphics.COLOR_LT_GRAY;
        // esquerda = fraco (pace lento / FC baixa, azul); direita = forte (pace rápido / FC alta, vermelho)
        var corEsq = azul;
        var corDir = Graphics.COLOR_RED;
        dc.setPenWidth(9);
        if (lim != null) {
            dc.setColor(corEsq, Graphics.COLOR_TRANSPARENT);
            dc.drawArc(cx, cy, r, Graphics.ARC_COUNTER_CLOCKWISE, 111, 150);
            dc.setColor(verde, Graphics.COLOR_TRANSPARENT);
            dc.drawArc(cx, cy, r, Graphics.ARC_COUNTER_CLOCKWISE, 70, 110);
            dc.setColor(corDir, Graphics.COLOR_TRANSPARENT);
            dc.drawArc(cx, cy, r, Graphics.ARC_COUNTER_CLOCKWISE, 30, 69);
        } else {
            dc.setColor(cinza, Graphics.COLOR_TRANSPARENT);
            dc.drawArc(cx, cy, r, Graphics.ARC_COUNTER_CLOCKWISE, 30, 150);
        }
        dc.setPenWidth(1);

        if (lim != null) {
            var lo = lim[0].toFloat();
            var hi = lim[1].toFloat();
            var dir = hi >= lo ? 1.0 : -1.0;
            var m = (hi - lo) * dir;
            var mMin = mTipo == FC ? 5.0 : 6.0;
            if (m < mMin) { m = mMin; }
            if (mValor != null) {
                var ini = lo - dir * m;
                var fim = hi + dir * m;
                var f = (mValor.toFloat() - ini) / (fim - ini);
                if (f < 0) { f = 0.0; }
                if (f > 1) { f = 1.0; }
                var ang = Math.toRadians(150.0 - 120.0 * f);
                var rp = r - 6;
                var rb = r - 21;
                dc.setColor(cor, Graphics.COLOR_TRANSPARENT);
                dc.fillPolygon([
                    [cx + rp * Math.cos(ang), cy - rp * Math.sin(ang)],
                    [cx + rb * Math.cos(ang + 0.1), cy - rb * Math.sin(ang + 0.1)],
                    [cx + rb * Math.cos(ang - 0.1), cy - rb * Math.sin(ang - 0.1)]
                ]);
            }
            // limites do alvo nas divisas da faixa verde
            var rl = r - 27;
            var a1 = Math.toRadians(110.0);
            var a2 = Math.toRadians(70.0);
            dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
            dc.drawText(cx + rl * Math.cos(a1) - 4, cy - rl * Math.sin(a1) + 3, Graphics.FONT_TINY, rotuloLimite(lim[0]), cent);
            dc.drawText(cx + rl * Math.cos(a2) + 4, cy - rl * Math.sin(a2) + 3, Graphics.FONT_TINY, rotuloLimite(lim[1]), cent);
        } else if (!mDiag.equals("")) {
            dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
            dc.drawText(cx, h * 0.17, Graphics.FONT_XTINY, mDiag, cent);
        } else if (mTipo == FC && mZona != null) {
            dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
            dc.drawText(cx, h * 0.17, Graphics.FONT_XTINY, "alvo zona " + mZona.format("%d"), cent);
        }

        // ---- medidas reais das fontes deste relógio ----
        var hX = dc.getFontHeight(Graphics.FONT_XTINY);
        var yLinha = (h * 0.53).toNumber();

        // linha logo acima da divisão: pace médio (alvo de pace) ou nome da etapa (alvo de FC)
        var hM = dc.getFontHeight(mFonteMed);
        var yMed = yLinha - 3 - hM / 2;
        dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
        if (mTipo == FC) {
            dc.drawText(cx, yMed, Graphics.FONT_XTINY, mRotulo.equals("PACE") ? "FC" : "FC · " + mRotulo, cent);
        } else {
            rotulado(dc, cx, yMed, "PACE MÉDIO", fmtPace(mMediaGeral), "", mFonteMed);
        }

        // número principal: entre os limites do alvo e a linha do pace médio
        var topo = (h * 0.21).toNumber();
        var base = yMed - hM / 2 - 3;
        var espaco = base - topo;
        dc.setColor(cor, Graphics.COLOR_TRANSPARENT);
        dc.drawText(cx, topo + espaco / 2, mFontePace, valor, cent);

        // ---- divisão de baixo: distância | FC (ou pace, quando o alvo é a FC) ----
        dc.setColor(cinza, Graphics.COLOR_TRANSPARENT);
        dc.setPenWidth(2);
        dc.drawLine(0, yLinha, w, yLinha);
        // a linha vertical para antes do contador e, na tela da FC, antes de "méd 6:10"
        dc.drawLine(cx, yLinha, cx, mTipo == FC ? yLinha + 50 : (mContador.equals("") ? h - 30 : (h * 0.82).toNumber()));
        dc.setPenWidth(1);

        var xe = cx - (w * 0.213).toNumber();
        var xd = cx + (w * 0.213).toNumber();
        var largMax = (w * 0.39).toNumber();
        var yRot = yLinha + hX / 2;
        var yVal = yRot + 25;
        var yPe = yRot + 53;
        var largPe = (w * 0.3).toNumber();

        var rotDist = "ETAPA";
        var valDist = mResta;
        var peNum = "";   // total da etapa: número e unidade
        var peUni = "";
        if (mTipo == LIVRE) {
            rotDist = "DISTÂNCIA";
        } else if (mResta.find("faltam ") == 0) {
            rotDist = "FALTAM";
            valDist = mResta.substring(7, mResta.length());
            if (mDurVal != null) {
                var tot = mDurTipo == Activity.WORKOUT_STEP_DURATION_DISTANCE ? fmtTotal(mDurVal.toFloat()) : fmtTempoTotal(mDurVal.toFloat());
                var it = tot.find(" ");
                peNum = tot.substring(0, it);
                peUni = tot.substring(it + 1, tot.length());
                if (mDurTipo == Activity.WORKOUT_STEP_DURATION_TIME) {
                    rotDist = "FALTAM · min";
                }
            }
        }
        // a unidade (m / km) vai para o título, e o número fica com a largura toda
        var esp = valDist.find(" ");
        if (esp != null) {
            rotDist = rotDist + " · " + valDist.substring(esp + 1, valDist.length());
            valDist = valDist.substring(0, esp);
            if (valDist.length() > 4) {
                valDist = valDist.substring(0, 4); // 10.25 km -> 10.2
            }
        }
        dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
        dc.drawText(xe, yRot, Graphics.FONT_XTINY, rotDist, cent);
        numeroGrande(dc, xe, yVal, valDist, mFonteDist, largMax);
        if (!peNum.equals("")) {
            var peRot = "de";
            if (largRotulado(dc, peRot, peNum, peUni, mFontePe) > largPe) {
                // não cabe tudo: "min" já está no título; nas distâncias sai o "de"
                if (peUni.equals("min")) { peUni = ""; } else { peRot = ""; }
            }
            rotulado(dc, xe + 11, yPe, peRot, peNum, peUni, mFontePe);
        }

        var z = zonaFc(mFc);
        if (mTipo == FC) {
            dc.drawText(xd, yRot, Graphics.FONT_XTINY, "PACE", cent);
            numeroGrande(dc, xd, yVal, fmtPace(mPaceAtual), mFonteDist, largMax);
            rotulado(dc, xd - 11, yPe, "méd", fmtPace(mMediaGeral), "", mFontePe);
        } else {
            dc.drawText(xd, yRot, Graphics.FONT_XTINY, z != null ? "FC · ZONA " + z.format("%d") : "FC", cent);
            dc.setColor(corZona(z, escuro), Graphics.COLOR_TRANSPARENT);
            numeroGrande(dc, xd - 2, yVal + 5, mFc != null ? mFc.format("%d") : "--", mFonteFc, largMax);
        }

        // ---- meia-lua de baixo: zonas de FC (Z1 cinza → Z5 vermelho); a zona atual fica mais grossa ----
        if (mZonasFc != null && mZonasFc.size() >= 6) {
            var zAtual = mFc != null ? z : null;
            for (var k = 1; k <= 5; k++) {
                var a0 = 225 + (k - 1) * 18;
                var atual = (zAtual != null && zAtual == k);
                dc.setColor(corZona(k, escuro), Graphics.COLOR_TRANSPARENT);
                dc.setPenWidth(atual ? 15 : 6);
                dc.drawArc(cx, cy, atual ? r + 2 : r + 1, Graphics.ARC_COUNTER_CLOCKWISE, a0 + 1, a0 + 17);
            }
            dc.setPenWidth(1);
        }

        // ---- contador de tiros: etiqueta no espaço livre entre os quadros e as zonas ----
        if (!mContador.equals("")) {
            var yC = (h * 0.885).toNumber();
            var ie = mContador.find(" ");
            var cRot = mContador.substring(0, ie);
            var cNum = mContador.substring(ie + 1, mContador.length());
            var lc = largRotulado(dc, cRot, cNum, "", mFontePe) + 16;
            dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
            dc.fillRoundedRectangle(cx - lc / 2, yC - 10, lc, 21, 10);
            dc.setColor(bg, Graphics.COLOR_TRANSPARENT);
            rotulado(dc, cx, yC, cRot, cNum, "", mFontePe);
        }
    }
}
