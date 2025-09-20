"use client";

import { useMemo } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  type ChartOptions
} from "chart.js";
import { Line } from "react-chartjs-2";
import type { StatsPoint } from "@/lib/types";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend);

type Props = {
  points: StatsPoint[];
};

export default function ProgressChart({ points }: Props) {
  const chartData = useMemo(() => {
    const labels = points.map((point) => new Date(point.created_at).toLocaleDateString());
    const buildDataset = (label: string, values: number[], color: string) => ({
      label,
      data: values,
      borderColor: color,
      backgroundColor: color,
      tension: 0.3,
      fill: false,
      pointRadius: 3
    });

    return {
      labels,
      datasets: [
        buildDataset(
          "Overall",
          points.map((point) => point.overall),
          "rgba(109, 40, 217, 0.9)"
        ),
        buildDataset(
          "Readability",
          points.map((point) => point.readability),
          "rgba(129, 140, 248, 0.9)"
        ),
        buildDataset(
          "Style",
          points.map((point) => point.style),
          "rgba(16, 185, 129, 0.9)"
        ),
        buildDataset(
          "Grammar",
          points.map((point) => point.grammar),
          "rgba(248, 113, 113, 0.9)"
        ),
        buildDataset(
          "Subjective",
          points.map((point) => point.subjective),
          "rgba(251, 191, 36, 0.9)"
        )
      ]
    };
  }, [points]);

  const options = useMemo<ChartOptions<"line">>(() => {
    return {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          ticks: {
            color: "#cbd5f5"
          },
          grid: {
            color: "rgba(148, 163, 184, 0.2)"
          }
        },
        x: {
          ticks: {
            color: "#cbd5f5"
          },
          grid: {
            color: "rgba(148, 163, 184, 0.1)"
          }
        }
      },
      plugins: {
        legend: {
          labels: {
            color: "#e2e8f0"
          }
        },
        title: {
          display: false
        }
      }
    };
  }, []);

  return (
    <div className="h-64">
      <Line data={chartData} options={options} />
    </div>
  );
}
