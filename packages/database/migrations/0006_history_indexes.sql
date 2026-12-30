CREATE INDEX lobby_seats_history_by_player ON lobby_seats(player_id,room_id);
--> statement-breakpoint
CREATE INDEX wallet_journals_history_time ON wallet_journals(created_at,id);
--> statement-breakpoint
CREATE INDEX lobby_rooms_competitive ON lobby_rooms(id) WHERE NOT private AND status='COMPLETED';
