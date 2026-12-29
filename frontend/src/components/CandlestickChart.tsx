import { useEffect, useRef } from 'react';
import { createChart, ColorType, IChartApi, Time } from 'lightweight-charts';
import { Candle } from '../types/trading';

interface Props {
  candles: Candle[];
  showEma?: boolean;
  showBollinger?: boolean;
  height?: number;
}

function calcEmaSeries(candles: Candle[], period: number) {
  if (candles.length === 0) return [];
  const k = 2 / (period + 1);
  let prev = candles[0].close;
  return candles.map((c, i) => {
    prev = i === 0 ? c.close : c.close * k + prev * (1 - k);
    return { time: c.time as Time, value: prev };
  });
}

function calcBollingerSeries(candles: Candle[], period = 20) {
  const upper: Array<{ time: Time; value: number }> = [];
  const lower: Array<{ time: Time; value: number }> = [];
  for (let i = 0; i < candles.length; i++) {
    const start = Math.max(0, i - period + 1);
    const slice = candles.slice(start, i + 1).map((c) => c.close);
    const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
    const std = Math.sqrt(slice.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / slice.length);
    upper.push({ time: candles[i].time as Time, value: mean + 2 * std });
    lower.push({ time: candles[i].time as Time, value: mean - 2 * std });
  }
  return { upper, lower };
}

export function CandlestickChart({ candles, showEma = true, showBollinger = false, height = 390 }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#0E1117' },
        textColor: '#8B95A5',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#171C26' },
        horzLines: { color: '#171C26' },
      },
      crosshair: {
        vertLine: { color: '#2E3748', width: 1, style: 2 },
        horzLine: { color: '#2E3748', width: 1, style: 2 },
      },
      rightPriceScale: {
        borderColor: '#1E232E',
      },
      timeScale: {
        borderColor: '#1E232E',
        timeVisible: true,
        secondsVisible: false,
      },
      width: el.clientWidth,
      height,
    });
    chartRef.current = chart;

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#10B981',
      downColor: '#EF4444',
      borderVisible: false,
      wickUpColor: '#10B981',
      wickDownColor: '#EF4444',
    });

    if (candles.length > 0) {
      candleSeries.setData(
        candles.map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );

      const volumeSeries = chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: '',
      });
      volumeSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
      volumeSeries.setData(
        candles.map((c) => ({
          time: c.time as Time,
          value: c.volume,
          color: c.close >= c.open ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.25)',
        }))
      );

      if (showEma) {
        const ema9 = chart.addLineSeries({ color: '#38BDF8', lineWidth: 1, priceLineVisible: false });
        const ema21 = chart.addLineSeries({ color: '#F59E0B', lineWidth: 1, priceLineVisible: false });
        ema9.setData(calcEmaSeries(candles, 9));
        ema21.setData(calcEmaSeries(candles, 21));
      }

      if (showBollinger) {
        const bb = calcBollingerSeries(candles, 20);
        const bbUp = chart.addLineSeries({
          color: 'rgba(148, 163, 184, 0.5)',
          lineWidth: 1,
          lineStyle: 2,
          priceLineVisible: false,
        });
        const bbLow = chart.addLineSeries({
          color: 'rgba(148, 163, 184, 0.5)',
          lineWidth: 1,
          lineStyle: 2,
          priceLineVisible: false,
        });
        bbUp.setData(bb.upper);
        bbLow.setData(bb.lower);
      }

      chart.timeScale().fitContent();
    }

    const ro = new ResizeObserver(() => {
      if (el && chartRef.current) {
        chartRef.current.applyOptions({ width: el.clientWidth });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [candles, showEma, showBollinger, height]);

  return <div ref={containerRef} className="w-full rounded border border-[#1E232E] overflow-hidden" />;
}
