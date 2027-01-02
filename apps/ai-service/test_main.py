import asyncio

import pytest

from main import analyze_match, choose_best_move


@pytest.fixture
def snakes():
    return [
        {
            "id": "p1",
            "alive": True,
            "dir": "RIGHT",
            "body": [{"x": 10, "y": 10}, {"x": 9, "y": 10}, {"x": 8, "y": 10}],
        }
    ]


def test_bot_uses_snakes_list(snakes):
    state = {"snakes": snakes, "food": [{"x": 11, "y": 10}]}
    assert choose_best_move(state, "p1") == ("RIGHT", False)


def test_bot_wraps_into_food_through_stunned_snake(snakes):
    moving = {**snakes[0], "dir": "UP", "body": [{"x": 10, "y": y} for y in range(3)]}
    opponent = {
        "id": "p2",
        "alive": True,
        "stunTicks": 10,
        "body": [{"x": 10, "y": 39}, {"x": 11, "y": 39}, {"x": 12, "y": 39}],
    }
    state = {"snakes": [moving, opponent], "food": [{"x": 10, "y": 39}]}

    assert choose_best_move(state, "p1") == ("UP", False)
    opponent["stunTicks"] = 0
    assert choose_best_move(state, "p1")[0] != "UP"


def test_heatmap_uses_match_frames(snakes):
    moved_snake = {**snakes[0], "body": [{"x": 11, "y": 10}, *snakes[0]["body"][:2]]}
    payload = {
        "snakes": [moved_snake],
        "frames": [{"snakes": snakes}, {"snakes": [moved_snake]}],
        "inputHistory": [
            {"playerId": "p1", "boost": True},
            {"playerId": "p1", "boost": False},
        ],
    }

    result = asyncio.run(analyze_match(payload))

    assert len(result["heatmap"]) == 40
    assert all(len(row) == 40 for row in result["heatmap"])
    assert result["heatmap"][10][8] == 0.5
    assert result["heatmap"][10][10] == 1
    assert result["aggression"] == {"p1": 0.5}
    assert result["totalInputs"] == 2


def test_difficulty_changes_reaction_and_boost(snakes):
    state = {"tick": 1, "snakes": snakes, "food": [{"x": 10, "y": 9}]}
    snakes[0]["body"].extend({"x": x, "y": 10} for x in (7, 6, 5))
    assert choose_best_move(state, "p1", "easy") == ("RIGHT", False)
    assert choose_best_move(state, "p1", "normal") == ("UP", False)
    assert choose_best_move(state, "p1", "hard") == ("UP", True)
