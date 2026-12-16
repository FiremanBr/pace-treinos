import Toybox.Activity;
import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;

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
    var mPaceAtual = null; // pace atual (s/km), mostrado embaixo quando o alvo é FC

    function initialize() {
        DataField.initialize();
    }

    // ---------- eventos ----------
    function onWorkoutStarted() as Void { marcarInicio(); }
    function onWorkoutStepComplete() as Void { marcarInicio(); }
    function onTimerReset() as Void {
        mIniDist = 0.0;
        mIniTempo = 0;
        mVels = [];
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
            var a = velocidade(lo);
            var b = velocidade(hi);
            if (a != null && b != null) {
                var vMax = a > b ? a : b;
                var vMin = a > b ? b : a;
                mLow = 1000.0 / vMax;
                mHigh = 1000.0 / vMin;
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
    }

    // a API devolve a velocidade em m/s; alguns firmwares mandam em mm/s
    function velocidade(v) {
        if (v == null) {
            return null;
        }
        var f = v.toFloat();
        if (f > 50.0) {
            f = f / 1000.0;
        }
        return (f > 0.3 && f < 15.0) ? f : null;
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

        mFc = info.currentHeartRate;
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
    function onUpdate(dc as Graphics.Dc) as Void {
        var bg = getBackgroundColor();
        var escuro = (bg == Graphics.COLOR_BLACK);
        var fg = escuro ? Graphics.COLOR_WHITE : Graphics.COLOR_BLACK;
        dc.setColor(fg, bg);
        dc.clear();

        var w = dc.getWidth();
        var h = dc.getHeight();
        var cx = w / 2;

        var cor = fg;
        var sit = situacao();
        if (sit != null) {
            if (sit == 0) {
                cor = escuro ? Graphics.COLOR_GREEN : Graphics.COLOR_DK_GREEN;
            } else if (sit > 0) {
                cor = Graphics.COLOR_RED;
            } else {
                cor = escuro ? Graphics.COLOR_BLUE : Graphics.COLOR_DK_BLUE;
            }
        }

        var valor = mTipo == FC ? (mValor != null ? mValor.format("%d") : "--") : fmtPace(mValor);
        var rotulo = mRotulo;
        if (mTipo == FC) {
            rotulo = mRotulo.equals("PACE") ? "FC" : "FC · " + mRotulo;
        }
        var fx = faixa();
        var cent = Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER;

        if (h >= 180) {
            // tela cheia (layout de 1 campo)
            dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
            dc.drawText(cx, h * 0.15, Graphics.FONT_XTINY, rotulo, cent);
            dc.setColor(cor, Graphics.COLOR_TRANSPARENT);
            dc.drawText(cx, h * 0.39, Graphics.FONT_NUMBER_THAI_HOT, valor, cent);
            dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
            if (!fx.equals("")) {
                dc.drawText(cx, h * 0.605, Graphics.FONT_MEDIUM, "alvo " + fx, cent);
            }
            dc.drawText(cx, h * 0.745, Graphics.FONT_MEDIUM, mResta, cent);
            var rod = "";
            if (mTipo == FC) {
                rod = "pace " + fmtPace(mPaceAtual);
            } else {
                rod = "FC " + (mFc != null ? mFc.format("%d") : "--");
                if (mTipo != LIVRE && mMedia != null) {
                    rod = rod + " · méd " + fmtPace(mMedia);
                }
            }
            dc.drawText(cx, h * 0.865, Graphics.FONT_TINY, rod, cent);
        } else if (h >= 100) {
            // meia tela
            dc.setColor(cor, Graphics.COLOR_TRANSPARENT);
            dc.drawText(cx, h * 0.38, Graphics.FONT_NUMBER_MEDIUM, valor, cent);
            dc.setColor(fg, Graphics.COLOR_TRANSPARENT);
            dc.drawText(cx, h * 0.78, Graphics.FONT_SMALL, fx.equals("") ? mResta : fx, cent);
        } else {
            dc.setColor(cor, Graphics.COLOR_TRANSPARENT);
            dc.drawText(cx, h * 0.45, Graphics.FONT_NUMBER_MILD, valor, cent);
        }
    }
}
