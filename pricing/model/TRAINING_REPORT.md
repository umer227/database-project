# Rate predictor - training report

* Dataset: https://github.com/yasintpl/car-rental-demand-forecasting (data/car-rental-dataset.csv) - 10,000 rentals (Australia, 2022-2025).
* Model: HistGradientBoostingRegressor (gradient-boosted decision trees, scikit-learn), 84 boosting iterations.
* Test set (2,000 rentals): R2 = 0.826, mean error 3.69% (always guessing the average: 8.7%).

## What the data says

* Weekend vs weekday (raw data): +0.09%
* Public holiday +-1 day vs normal day (raw data): -0.20%
* Model, holiday effect: +0.00 points

## Feature importance (permutation, R2 drop)

| Feature | Importance |
|---|---|
| car_type | 1.0015 |
| fuel | 0.4056 |
| month | 0.0353 |
| customer_type | 0.0003 |
| channel | -0.0 |
| holiday | 0.0 |
| dow | -0.0001 |
| days | -0.0003 |

## Learned effects (% vs average)

* **day_of_week_pct**: 0: -0.1%, 1: -0.1%, 2: -0.1%, 3: +0.0%, 4: +0.1%, 5: +0.1%, 6: +0.1%
* **holiday_pct**: 0: -0.0%, 1: +0.0%
* **month_pct**: 1: -1.6%, 2: -1.5%, 3: -1.5%, 4: -1.1%, 5: -0.9%, 6: -0.8%, 7: +0.6%, 8: +0.9%, 9: +1.3%, 10: +1.5%, 11: +1.5%, 12: +2.1%
* **car_type_pct**: Budget: -6.0%, Standard: -2.8%, Premium: +16.6%
* **fuel_pct**: Petrol: -3.3%, Diesel: -3.2%, Hybrid: +3.6%, Electric: +10.3%
* **customer_type_pct**: Personal: +0.1%, Business: -0.0%
* **channel_pct**: Website: -0.0%, Mobile App: +0.0%, Phone: -0.0%, Walk-in: +0.0%
